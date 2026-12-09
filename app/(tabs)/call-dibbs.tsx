/**
 * Call Dibbs tab (route `/call-dibbs`): ask the Dibbs team for an offer on
 * something with no posted bounty, and follow the requests you've sent. The
 * request form and request page are the existing `/dibbs-offer` routes, which
 * handle signing in and campus email verification themselves.
 */
import React from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { RefetchBanner } from '@/components/ui/RefetchBanner';
import { RequestRow } from '@/components/dibbs/RequestRow';
import { AccountButton } from '@/components/AccountButton';
import { space } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { trpc } from '@/lib/trpc';

export default function CallDibbsScreen() {
  const router = useRouter();
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const query = trpc.dibbsOffer.mine.useQuery(undefined, { enabled: signedIn });
  const rows = signedIn ? (query.data ?? []) : [];

  const header = (
    <View style={styles.header}>
      {query.isError && query.data ? <RefetchBanner onRetry={() => query.refetch()} /> : null}
      <View style={styles.titleRow}>
        <Text variant="title" accessibilityRole="header" style={styles.title}>
          Call Dibbs
        </Text>
        <AccountButton />
      </View>
      <Text variant="body" color="inkMuted">
        Send photos of something you want to sell, and the Dibbs team can send you an estimate. Nothing is posted
        publicly, and you can say no at any point.
      </Text>
      <Button title="Call Dibbs" size="lg" onPress={() => router.push('/dibbs-offer/new')} />
      {rows.length > 0 ? (
        <Text variant="heading" accessibilityRole="header" style={styles.listTitle}>
          Your requests
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen padded={false}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.list}
        refreshing={signedIn && query.isRefetching}
        onRefresh={signedIn ? () => void query.refetch() : undefined}
        ListHeaderComponent={header}
        ListEmptyComponent={
          !signedIn ? null : query.isPending ? (
            <Skeleton height={96} />
          ) : query.isError && !query.data ? (
            <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
          ) : (
            <Text variant="bodySm" color="inkMuted">
              Requests you send show up here.
            </Text>
          )
        }
        renderItem={({ item }) => <RequestRow item={item} onPress={() => router.push(`/dibbs-offer/${item.id}`)} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { padding: space.lg, paddingBottom: space.huge, gap: space.md },
  header: { gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1 },
  listTitle: { marginTop: space.md },
});
