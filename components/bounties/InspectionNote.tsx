/**
 * The two points every bounty highlights: the item must work, and the price
 * may be lowered after inspection. Shown on the bounty, in the claim review
 * and on a booked claim, so the seller sees it before and after booking.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { INSPECTION_RULE, WORKING_RULE } from '@/components/bounties/copy';
import { colors, radius, space } from '@/constants/theme';

export function InspectionNote() {
  return (
    <View style={styles.box} accessibilityRole="summary" accessibilityLabel={`${WORKING_RULE} ${INSPECTION_RULE}`}>
      <Text variant="bodySm" weight="600">
        {`✓ ${WORKING_RULE}`}
      </Text>
      <Text variant="bodySm" weight="600">
        {`↓ ${INSPECTION_RULE}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: space.xs,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.warningSoft,
    borderLeftWidth: 4,
    borderLeftColor: colors.warning,
  },
});
