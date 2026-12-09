/**
 * "My bounties" (route `/bounties/claims`): the signed-in student's own
 * bookings, newest first. Reached from the Profile row.
 */
import React, { useEffect } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { shortWhen } from '@/components/booking/time';
import { claimStatusCopy } from '@/components/bounties/copy';
import { space } from '@/constants/theme';
import { useAuth, useRequireAuth } from '@/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import { formatPrice } from '@/utils/format';

export default function MyBountiesScreen() {
  const router = useRouter();
  const { status } = useAuth();
  const requireAuth = useRequireAuth();

  useEffect(() => {
    if (status === 'signedOut') requireAuth('/bounties/claims');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const query = trpc.bounty.myClaims.useQuery(undefined, { enabled: status === 'signedIn' });

  if (status !== 'signedIn' || query.isPending) {
    return (
      <Screen scroll>
        <Stack.Screen options={{ title: 'My bounties' }} />
        <View style={styles.skeletons}>
          <Skeleton height={80} />
          <Skeleton height={80} />
        </View>
      </Screen>
    );
  }
  if (!query.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'My bounties' }} />
        <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      <Stack.Screen options={{ title: 'My bounties' }} />
      <FlatList
        data={query.data}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.list}
        refreshing={query.isRefetching}
        onRefresh={() => query.refetch()}
        ListEmptyComponent={
          <EmptyState
            title="No bounties booked"
            body="See what Dibbs will pay for, and book a time to sell one."
            actionLabel="See bounties"
            onAction={() => router.push('/bounties')}
          />
        }
        renderItem={({ item }) => {
          const copy = claimStatusCopy(item.status);
          const when = `${shortWhen(item.meetupStartsAt, item.timezone)} · ${item.spotName}`;
          return (
            <Card
              onPress={() => router.push({ pathname: '/bounties/claims/[id]', params: { id: item.id } })}
              style={styles.row}
              accessibilityLabel={`${item.title}, ${formatPrice(item.priceCents)}. ${copy.label}. ${when}.`}
            >
              <View style={styles.info}>
                <Text variant="heading">{item.title}</Text>
                <Text variant="caption" color="inkMuted">
                  {when}
                </Text>
                <View style={styles.badges}>
                  <Badge kind="status" label={copy.label} tone={copy.tone} />
                </View>
              </View>
              <Text variant="title" color="accent">
                {formatPrice(item.priceCents)}
              </Text>
            </Card>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  skeletons: { gap: space.md, paddingTop: space.lg },
  list: { padding: space.lg, paddingBottom: space.huge, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  info: { flex: 1, gap: space.xs },
  badges: { flexDirection: 'row' },
});
