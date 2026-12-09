/**
 * "My bounties" (route `/bounties/claims`): everything the signed-in student is
 * selling to Dibbs, newest first: bounty meetups they booked, then the requests
 * they sent through Call Dibbs. Reached from the Profile row.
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
import { RefetchBanner } from '@/components/ui/RefetchBanner';
import { RequestRow } from '@/components/dibbs/RequestRow';
import type { DibbsOfferSummary } from '@/components/dibbs/status';
import { shortWhen } from '@/components/booking/time';
import { claimStatusCopy } from '@/components/bounties/copy';
import { space } from '@/constants/theme';
import { useAuth, useRequireAuth } from '@/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/types';
import { formatPrice } from '@/utils/format';

type Claim = RouterOutputs['bounty']['myClaims'][number];

type Row =
  | { kind: 'heading'; key: string; title: string }
  | { kind: 'claim'; key: string; claim: Claim }
  | { kind: 'request'; key: string; request: DibbsOfferSummary };

export default function MyBountiesScreen() {
  const router = useRouter();
  const { status, user } = useAuth();
  const requireAuth = useRequireAuth();

  useEffect(() => {
    if (status === 'signedOut') requireAuth('/bounties/claims');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const signedIn = status === 'signedIn';
  // Only a verified account can have booked a bounty; anyone signed in can have requests.
  const canBook = signedIn && !!user?.canPost;
  const claims = trpc.bounty.myClaims.useQuery(undefined, { enabled: canBook });
  const requests = trpc.dibbsOffer.mine.useQuery(undefined, { enabled: signedIn });
  const refetch = () => {
    if (canBook) void claims.refetch();
    void requests.refetch();
  };
  const error = claims.error ?? requests.error;

  if (!signedIn || requests.isPending || (canBook && claims.isPending)) {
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
  if (error && !claims.data && !requests.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'My bounties' }} />
        <ErrorState message={error.message} onRetry={refetch} />
      </Screen>
    );
  }

  const booked = claims.data ?? [];
  const sent = requests.data ?? [];
  const rows: Row[] = [
    ...(booked.length ? [{ kind: 'heading' as const, key: 'h-claims', title: 'Bounty meetups' }] : []),
    ...booked.map((claim) => ({ kind: 'claim' as const, key: claim.id, claim })),
    ...(sent.length ? [{ kind: 'heading' as const, key: 'h-requests', title: 'Call Dibbs requests' }] : []),
    ...sent.map((request) => ({ kind: 'request' as const, key: request.id, request })),
  ];

  return (
    <Screen padded={false}>
      <Stack.Screen options={{ title: 'My bounties' }} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={styles.list}
        refreshing={claims.isRefetching || requests.isRefetching}
        onRefresh={refetch}
        ListHeaderComponent={error ? <RefetchBanner onRetry={refetch} /> : null}
        ListEmptyComponent={
          <EmptyState
            title="Nothing here yet"
            body="See what Dibbs will pay for, or call Dibbs about something else."
            actionLabel="See bounties"
            onAction={() => router.dismissTo('/bounties')}
          />
        }
        renderItem={({ item }) => {
          if (item.kind === 'heading') {
            return (
              <Text variant="heading" accessibilityRole="header">
                {item.title}
              </Text>
            );
          }
          if (item.kind === 'request') {
            return <RequestRow item={item.request} onPress={() => router.push(`/dibbs-offer/${item.request.id}`)} />;
          }
          const c = item.claim;
          const copy = claimStatusCopy(c.status);
          const when = `${shortWhen(c.meetupStartsAt, c.timezone)} · ${c.spotName}`;
          return (
            <Card
              onPress={() => router.push({ pathname: '/bounties/claims/[id]', params: { id: c.id } })}
              style={styles.row}
              accessibilityLabel={`${c.title}, ${formatPrice(c.priceCents)}. ${copy.label}. ${when}.`}
            >
              <View style={styles.info}>
                <Text variant="heading">{c.title}</Text>
                <Text variant="caption" color="inkMuted">
                  {when}
                </Text>
                <View style={styles.badges}>
                  <Badge kind="status" label={copy.label} tone={copy.tone} />
                </View>
              </View>
              <Text variant="title" color="accent">
                {formatPrice(c.priceCents)}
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
