/**
 * The catch-all "bounty": anything without a posted price goes to the Call
 * Dibbs tab. A built-in card, not a row in the bounties table.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, Send } from 'lucide-react-native';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { colors, space } from '@/constants/theme';

export function AskDibbsCard() {
  const router = useRouter();
  return (
    <Card
      onPress={() => router.navigate('/call-dibbs')}
      style={styles.card}
      accessibilityLabel="Don’t see your item? Ask Dibbs for an offer. Opens Call Dibbs."
    >
      <Send size={22} color={colors.accentInk} />
      <View style={styles.text}>
        <Text variant="heading" color="accentInk">
          Don’t see your item?
        </Text>
        <Text variant="bodySm" color="accentInk">
          Ask Dibbs for an offer.
        </Text>
      </View>
      <ChevronRight size={20} color={colors.accentInk} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.accentSoft },
  text: { flex: 1, gap: 2 },
});
