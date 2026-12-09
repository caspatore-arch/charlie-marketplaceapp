/**
 * Staff bounties (route `/staff/bounties`, optional `?section=hours`): booked
 * meetups, the bounties, the hours students can book, and the way into the
 * custom offer (Call Dibbs) queue. Buying team only. Team emails link here with
 * `?claim=<id>`, which puts that booking first.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Chip } from '@/components/ui/Chip';
import { Button } from '@/components/ui/Button';
import { StaffGate } from '@/components/dibbs-staff/StaffGate';
import { BountiesSection } from '@/components/bounties/staff/BountiesSection';
import { ClaimsSection } from '@/components/bounties/staff/ClaimsSection';
import { HoursSection } from '@/components/bounties/staff/HoursSection';
import { space } from '@/constants/theme';

const SECTIONS = [
  { key: 'claims', label: 'Claims' },
  { key: 'bounties', label: 'Bounties' },
  { key: 'hours', label: 'Hours' },
  { key: 'offers', label: 'Custom offers' },
] as const;
type Section = (typeof SECTIONS)[number]['key'];

export default function StaffBountiesScreen() {
  const params = useLocalSearchParams<{ section?: string; claim?: string }>();
  const [section, setSection] = useState<Section>(SECTIONS.find((s) => s.key === params.section)?.key ?? 'claims');
  return (
    <StaffGate returnTo={params.claim ? `/staff/bounties?claim=${encodeURIComponent(params.claim)}` : '/staff/bounties'}>
      <Screen scroll contentContainerStyle={styles.content}>
        <Stack.Screen options={{ title: 'Bounties (staff)' }} />
        <Text variant="caption" color="inkMuted">
          Dibbs buying team
        </Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Section">
          {SECTIONS.map((s) => (
            <Chip key={s.key} label={s.label} selected={section === s.key} onPress={() => setSection(s.key)} />
          ))}
        </View>
        {section === 'claims' ? <ClaimsSection highlightId={params.claim} /> : null}
        {section === 'bounties' ? <BountiesSection /> : null}
        {section === 'hours' ? <HoursSection /> : null}
        {section === 'offers' ? <CustomOffers /> : null}
      </Screen>
    </StaffGate>
  );
}

/** Call Dibbs requests have their own queue; this is the way into it. */
function CustomOffers() {
  const router = useRouter();
  return (
    <View style={styles.offers}>
      <Text variant="body">Students use Call Dibbs for items that have no posted bounty.</Text>
      <Button title="Open the custom offer queue" onPress={() => router.push('/staff/dibbs-offers')} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.md, paddingTop: space.md, paddingBottom: space.huge },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  offers: { gap: space.md },
});
