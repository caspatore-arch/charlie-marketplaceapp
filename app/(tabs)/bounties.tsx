/**
 * Bounties tab (route `/bounties`): what Dibbs will pay for specific items on
 * this campus. Booking one needs a verified account. Anything without a posted
 * price goes to the Call Dibbs tab through the pinned card.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { RefetchBanner } from '@/components/ui/RefetchBanner';
import { DemoBadge } from '@/components/DemoBadge';
import { AccountButton } from '@/components/AccountButton';
import { AskDibbsCard } from '@/components/bounties/AskDibbsCard';
import { PAYMENT_RULE, type BountySummary } from '@/components/bounties/copy';
import { CATEGORIES, CATEGORY_LABELS, CONDITION_LABELS, DEFAULT_CAMPUS_SLUG, type Category } from '@/constants/campus';
import { colors, radius, space } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { useUrlParam } from '@/hooks/useUrlParam';
import { resolveMediaUrl, trpc } from '@/lib/trpc';
import { formatPrice } from '@/utils/format';

export default function BountiesScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const campuses = trpc.campus.list.useQuery();
  const campusId =
    user?.campusId ?? (campuses.data?.find((c) => c.slug === DEFAULT_CAMPUS_SLUG) ?? campuses.data?.[0])?.id;

  // Category and search live in the address (`/bounties?category=tech&q=desk`)
  // so a filtered view can be linked; defaults are left out. Typing updates
  // the input at once and the address (and so the query) after a short pause.
  const [category, setCategory] = useUrlParam('category', ['all', ...CATEGORIES] as readonly (Category | 'all')[], 'all');
  const params = useLocalSearchParams<{ q?: string | string[] }>();
  const navigation = useNavigation();
  const search = (Array.isArray(params.q) ? params.q[0] : params.q)?.trim() ?? '';
  const [searchInput, setSearchInput] = useState(search);
  const setSearch = useCallback(
    (next: string) =>
      (navigation as unknown as { setParams: (p: Record<string, unknown>) => void }).setParams({
        q: next || undefined,
      }),
    [navigation],
  );
  useEffect(() => {
    const handle = setTimeout(() => {
      const next = searchInput.trim();
      if (next !== search) setSearch(next);
    }, 300);
    return () => clearTimeout(handle);
    // `search` is deliberately not a dependency: only typing starts the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput, setSearch]);

  const query = trpc.bounty.list.useQuery(
    { campusId: campusId ?? '', category: category === 'all' ? undefined : category, search: search || undefined },
    { enabled: !!campusId, placeholderData: (previous) => previous },
  );
  const filtered = category !== 'all' || !!search;
  const failed = query.error ?? campuses.error;

  const header = (
    <View style={styles.header}>
      {query.isError && query.data ? <RefetchBanner onRetry={() => query.refetch()} /> : null}
      <View style={styles.titleRow}>
        <Text variant="title" accessibilityRole="header" style={styles.title}>
          Dibbs will pay for these
        </Text>
        <AccountButton />
      </View>
      <Text variant="bodySm" color="inkMuted">
        {`Have one? Book a time to meet our team on campus. ${PAYMENT_RULE}`}
      </Text>
      <Input
        value={searchInput}
        onChangeText={setSearchInput}
        placeholder="Search bounties"
        accessibilityLabel="Search bounties"
        autoCorrect={false}
        returnKeyType="search"
      />
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Category">
        <Chip label="All" selected={category === 'all'} onPress={() => setCategory('all')} />
        {CATEGORIES.map((c) => (
          <Chip key={c} label={CATEGORY_LABELS[c]} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </View>
      <AskDibbsCard />
    </View>
  );

  return (
    <Screen padded={false}>
      <FlatList
        data={query.data ?? []}
        keyExtractor={(b) => b.id}
        contentContainerStyle={styles.list}
        keyboardDismissMode="on-drag"
        refreshing={query.isRefetching}
        onRefresh={() => query.refetch()}
        ListHeaderComponent={header}
        ListEmptyComponent={
          failed ? (
            <ErrorState
              message={failed.message}
              onRetry={() => {
                void campuses.refetch();
                if (campusId) void query.refetch();
              }}
            />
          ) : query.isPending ? (
            <View style={styles.skeletons}>
              <Skeleton height={88} />
              <Skeleton height={88} />
              <Skeleton height={88} />
            </View>
          ) : (
            <View style={styles.empty}>
              <EmptyState
                title={filtered ? 'No bounties match' : 'No bounties right now'}
                body={
                  filtered
                    ? 'Try another search or category.'
                    : 'When Dibbs is looking to buy something, it shows up here with the price.'
                }
                actionLabel={filtered ? 'Show all' : undefined}
                onAction={
                  filtered
                    ? () => {
                        setCategory('all');
                        setSearchInput('');
                        setSearch('');
                      }
                    : undefined
                }
              />
              {filtered ? <AskDibbsCard /> : null}
            </View>
          )
        }
        renderItem={({ item }) => (
          <BountyRow item={item} onPress={() => router.push({ pathname: '/bounties/[id]', params: { id: item.id } })} />
        )}
      />
    </Screen>
  );
}

function BountyRow({ item, onPress }: { item: BountySummary; onPress: () => void }) {
  const price = formatPrice(item.priceCents);
  return (
    <Card
      onPress={onPress}
      style={styles.row}
      accessibilityLabel={`${item.title}. Dibbs pays up to ${price}. Must work; price may be lowered after inspection.${item.isFilled ? ' Filled for now.' : ''}${item.isDemo ? ' Demo.' : ''}`}
    >
      {item.imageUrl ? (
        <Image source={{ uri: resolveMediaUrl(item.imageUrl) }} style={styles.image} contentFit="cover" />
      ) : null}
      <View style={styles.info}>
        <Text variant="heading" numberOfLines={2}>
          {item.title}
        </Text>
        <Text variant="caption" color="inkMuted">
          {`${CATEGORY_LABELS[item.category]} · ${CONDITION_LABELS[item.minCondition]} or better`}
        </Text>
        <Text variant="caption" color="warning" weight="600">
          Must work · price may drop after inspection
        </Text>
        {item.isDemo || item.isFilled ? (
          <View style={styles.badges}>
            <DemoBadge visible={item.isDemo} />
            {item.isFilled ? <Badge kind="status" label="Filled for now" tone="neutral" /> : null}
          </View>
        ) : null}
      </View>
      <View style={styles.price}>
        <Text variant="caption" color="inkMuted">
          Dibbs pays up to
        </Text>
        <Text variant="title" color={item.isFilled ? 'inkMuted' : 'accent'}>
          {price}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { padding: space.lg, paddingBottom: space.huge, gap: space.md },
  header: { gap: space.md, marginBottom: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  skeletons: { gap: space.md },
  empty: { gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 88 },
  image: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  info: { flex: 1, gap: space.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  price: { alignItems: 'flex-end' },
});
