/** One of the seller's private requests to the Dibbs team, as a tappable card. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/components/ui/Text';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { estimateText, statusCopy, type DibbsOfferSummary } from '@/components/dibbs/status';
import { colors, radius, space } from '@/constants/theme';
import { resolveMediaUrl } from '@/lib/trpc';
import { formatRelative } from '@/utils/format';

const SHOWS_ESTIMATE = ['offered', 'meetup_proposed', 'meetup_confirmed'];

export function RequestRow({ item, onPress }: { item: DibbsOfferSummary; onPress: () => void }) {
  const copy = statusCopy({
    status: item.status,
    meetupProposedBy: item.sellerActionNeeded ? 'dibbs' : 'seller',
  });
  const estimate =
    SHOWS_ESTIMATE.includes(item.status) && item.estimateLowCents != null && item.estimateHighCents != null
      ? `Estimate ${estimateText(item.estimateLowCents, item.estimateHighCents)}, subject to inspection`
      : null;
  return (
    <Card
      onPress={onPress}
      style={styles.row}
      accessibilityLabel={`${item.itemName}. ${copy.label}.${item.sellerActionNeeded ? ' Your turn.' : ''} Opens the request.`}
    >
      {item.coverUrl ? (
        <Image
          source={{ uri: resolveMediaUrl(item.coverUrl) }}
          style={styles.cover}
          contentFit="cover"
          accessibilityLabel={`Photo of ${item.itemName}`}
        />
      ) : (
        <View style={styles.cover} />
      )}
      <View style={styles.info}>
        <Text variant="heading" numberOfLines={2}>
          {item.itemName}
        </Text>
        <View style={styles.badges}>
          <Badge kind="status" label={copy.label} tone={copy.tone} />
          {item.sellerActionNeeded ? <Badge kind="status" label="Your turn" tone="warning" /> : null}
        </View>
        {estimate ? (
          <Text variant="caption" color="inkMuted">
            {estimate}
          </Text>
        ) : null}
        <Text variant="caption" color="inkFaint">
          {`Updated ${formatRelative(item.updatedAt)}`}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  cover: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  info: { flex: 1, gap: space.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
