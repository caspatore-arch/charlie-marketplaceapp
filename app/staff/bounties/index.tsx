/**
 * Staff bounties (route `/staff/bounties`, optional `?section=hours`): booked
 * meetups, the bounties, and the hours students can book. Buying team only.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Chip } from '@/components/ui/Chip';
import { StaffGate } from '@/components/dibbs-staff/StaffGate';
import { BountiesSection } from '@/components/bounties/staff/BountiesSection';
import { ClaimsSection } from '@/components/bounties/staff/ClaimsSection';
import { HoursSection } from '@/components/bounties/staff/HoursSection';
import { space } from '@/constants/theme';

const SECTIONS = [
  { key: 'claims', label: 'Claims' },
  { key: 'bounties', label: 'Bounties' },
  { key: 'hours', label: 'Hours' },
] as const;
type Section = (typeof SECTIONS)[number]['key'];

export default function StaffBountiesScreen() {
  const params = useLocalSearchParams<{ section?: string }>();
  const [section, setSection] = useState<Section>(SECTIONS.find((s) => s.key === params.section)?.key ?? 'claims');
  return (
    <StaffGate returnTo="/staff/bounties">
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
        {section === 'claims' ? <ClaimsSection /> : section === 'bounties' ? <BountiesSection /> : <HoursSection />}
      </Screen>
    </StaffGate>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.md, paddingTop: space.md, paddingBottom: space.huge },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
