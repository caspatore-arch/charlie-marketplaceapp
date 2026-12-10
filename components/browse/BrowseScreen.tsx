/**
 * Browse screen (served at /browse and /browse/<category>): campus header, filter row (category / Hottest / pickup today /
 * price / size), infinite-scrolling listing grid (1 column on phones up to 4 on
 * wide desktops), pull-to-refresh, skeleton loading, and empty/error states.
 * Newest first unless Hottest is on. Each listing shows its likes, shares and
 * up to two top comments. Works signed-out — every query here is
 * `listing.feed` (public) plus `campus.list` (public); liking needs sign-in.
 *
 * All filter state lives in the address (category in the path, the rest in the
 * query; see lib/urls.ts). Opening an address restores it. Filters write with
 * setParams and a category change with replace, so neither adds history
 * entries and Back from a listing returns to the same filtered address.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Heart, LayoutGrid, Layers, Search } from 'lucide-react-native';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Logo } from '@/components/ui/Logo';
import { RefetchBanner } from '@/components/ui/RefetchBanner';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FeedListingCard } from '@/components/browse/FeedListingCard';
import { EmptyFeedSell } from '@/components/browse/EmptyFeedSell';
import { BountiesBrowseCard } from '@/components/bounties/BountiesBrowseCard';
import { AccountButton } from '@/components/AccountButton';
import { FilterBar, type CategoryFilter } from '@/components/browse/FilterBar';
import { SearchBar } from '@/components/browse/SearchBar';
import { PriceFilterSheet } from '@/components/browse/PriceFilterSheet';
import { SizeFilterSheet } from '@/components/browse/SizeFilterSheet';
import { BrowseGridSkeleton } from '@/components/browse/BrowseGridSkeleton';
import { SwipeDeck } from '@/components/browse/SwipeDeck';
import { trpc } from '@/lib/trpc';
import { TextLink } from '@/components/ui/TextLink';
import { useAuth, useRequireAuth } from '@/hooks/useAuth';
import { usePageMeta } from '@/hooks/usePageMeta';
import browseMeta from '@/lib/browse-meta.json';
import { browseHref, DEFAULT_BROWSE, listingPath, parseBrowse, type BrowseState } from '@/lib/urls';
import { breakpoints, colors, minTouchHeight, radius, space } from '@/constants/theme';
import { DEFAULT_CAMPUS_SLUG, CLOTHING_SIZE_OPTIONS, SHOE_SIZE_OPTIONS } from '@/constants/campus';
import { formatPrice } from '@/utils/format';
import type { FeedListing, ListingCard as ListingCardType } from '@/types';

/** Query keys the Browse address uses (the category is the path). */
const QUERY_KEYS = ['q', 'min', 'max', 'size', 'pickup', 'sort', 'view', 'archive'] as const;

/** Canonical query params for a state, with every absent key set to undefined so setParams drops it. */
function queryFor(next: BrowseState): Record<string, string | undefined> {
  const qs = new URLSearchParams(browseHref(next).split('?')[1] ?? '');
  const out: Record<string, string | undefined> = {};
  for (const k of QUERY_KEYS) out[k] = qs.get(k) ?? undefined;
  return out;
}

const keyExtractor = (item: FeedListing) => item.id;

/**
 * Desktop content cap for Browse. The other tabs keep the 860px column; the
 * listing grid is the one screen that should use a wide monitor.
 */
const BROWSE_MAX_WIDTH = 1280;

/** Columns by window width: one roomy photo-post column on phones, up to four on wide screens. */
function columnsFor(windowWidth: number): 1 | 2 | 3 | 4 {
  if (windowWidth >= 1200) return 4;
  if (windowWidth >= 900) return 3;
  if (windowWidth >= breakpoints.md) return 2;
  return 1;
}

/**
 * One grid cell. Memoized so a parent state change (typing in search, opening
 * a sheet, a fetch flag flipping) does not re-render every visible card: all
 * props here are primitives or stable references, and `onOpen` is a single
 * callback shared by every cell (ListingCard calls it with its own id).
 */
const GridCell = memo(function GridCell({
  item,
  maxWidth,
  inset,
  onOpen,
}: {
  item: FeedListing;
  maxWidth: `${number}%`;
  /** Side padding for the single phone column (multi-column rows pad themselves). */
  inset: boolean;
  onOpen: (listing: { id: string; title: string }) => void;
}) {
  return (
    <View style={[styles.gridCell, { maxWidth }, inset && styles.cellInset]}>
      <FeedListingCard item={item} onOpen={onOpen} />
    </View>
  );
});

export default function BrowseScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const requireAuth = useRequireAuth();
  const { status } = useAuth();
  const utils = trpc.useUtils();

  // Everything the feed depends on comes from the address.
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const state = parseBrowse(params.category, params);
  const { category: urlCategory, sort, view: viewMode, archived, pickupToday } = state;
  const category: CategoryFilter = urlCategory ?? 'all';
  // Same strings as the pre-rendered /browse pages (lib/browse-meta.json is
  // shared with scripts/seo/pages.mjs). The canonical address never carries
  // the query; a search makes the page noindex.
  const pageMeta = (browseMeta as Record<string, { title: string; description: string }>)[urlCategory ?? 'all'];
  usePageMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    canonicalPath: urlCategory ? `/browse/${urlCategory}` : '/browse',
    noindex: state.q.trim() !== '',
  });
  const minCents = state.minCents ?? undefined;
  const maxCents = state.maxCents ?? undefined;
  const size = state.size ?? undefined;
  const debouncedSearch = state.q.trim();
  // Latest state for callbacks that fire later (debounce) without re-creating them.
  const stateRef = useRef(state);

  /** Change options other than the category: replaces this entry's query, no new history. */
  const patch = useCallback(
    (change: Partial<BrowseState>) => {
      const next = { ...stateRef.current, ...change };
      stateRef.current = next;
      (navigation as unknown as { setParams: (p: Record<string, unknown>) => void }).setParams(queryFor(next));
    },
    [navigation],
  );

  // Use useWindowDimensions (not Dimensions.get) so resizing a desktop
  // browser window updates the column count. Dimensions.get freezes at the
  // width the app started at (see components/PhotoGallery.tsx ~line 31).
  // Phones get one roomy column (large photos, like a photo post); the count
  // grows with the window up to 4 on wide desktops (see columnsFor).
  const { width: windowWidth } = useWindowDimensions();
  const numColumns = columnsFor(windowWidth);

  const campusQuery = trpc.campus.list.useQuery();
  const campus = useMemo(() => {
    const list = campusQuery.data ?? [];
    return list.find((c) => c.slug === DEFAULT_CAMPUS_SLUG) ?? list[0];
  }, [campusQuery.data]);

  // `archived` is the Archive: unsold listings past their 24 hours, newest
  // first. They stay likeable and commentable, and a buyer can still propose a
  // time and place.
  const [priceSheetOpen, setPriceSheetOpen] = useState(false);
  const [sizeSheetOpen, setSizeSheetOpen] = useState(false);

  // The box keeps what is typed; the address gets `q` after 300 ms of quiet.
  // `lastQ` is the last value either side wrote, so an address change from
  // elsewhere (Back, a pasted link) updates the box but typing never fights it.
  const [searchInput, setSearchInput] = useState(state.q);
  const searchInputRef = useRef(searchInput);
  useEffect(() => {
    stateRef.current = state;
    searchInputRef.current = searchInput;
  });
  const lastQ = useRef(state.q.trim());
  useEffect(() => {
    const handle = setTimeout(() => {
      const next = searchInput.trim();
      if (next === lastQ.current) return;
      lastQ.current = next;
      patch({ q: next });
    }, 300);
    return () => clearTimeout(handle);
  }, [searchInput, patch]);
  useEffect(() => {
    const fromUrl = state.q.trim();
    if (fromUrl !== lastQ.current) {
      lastQ.current = fromUrl;
      setSearchInput(state.q);
    }
  }, [state.q]);
  const hasSearch = debouncedSearch.length > 0;

  const sizeVisible = category === 'clothing' || category === 'shoes';
  const sizeOptions = category === 'clothing' ? CLOTHING_SIZE_OPTIONS : category === 'shoes' ? SHOE_SIZE_OPTIONS : [];

  // A category lives in the path, so changing it replaces the entry (same
  // screen, same other filters, no history growth). Size only fits clothing
  // and shoes, so it is dropped for the others.
  const handleCategoryChange = useCallback(
    (next: CategoryFilter) => {
      const nextCategory = next === 'all' ? null : next;
      const keepSize = nextCategory === 'clothing' || nextCategory === 'shoes';
      router.replace(
        browseHref({
          ...stateRef.current,
          q: searchInputRef.current.trim(),
          category: nextCategory,
          size: keepSize ? stateRef.current.size : null,
        }) as never,
      );
    },
    [router],
  );

  const filtersActive =
    category !== 'all' ||
    sort !== 'new' ||
    archived ||
    pickupToday ||
    minCents !== undefined ||
    maxCents !== undefined ||
    (sizeVisible && size !== undefined);

  const clearFiltersAndSearch = useCallback(() => {
    lastQ.current = '';
    setSearchInput('');
    router.replace(browseHref({ ...DEFAULT_BROWSE, view: stateRef.current.view }) as never);
  }, [router]);

  const priceLabel = useMemo(() => {
    if (minCents === undefined && maxCents === undefined) return 'Price';
    if (minCents !== undefined && maxCents !== undefined) {
      return `${formatPrice(minCents)}–${formatPrice(maxCents)}`;
    }
    if (minCents !== undefined) return `${formatPrice(minCents)}+`;
    return `Up to ${formatPrice(maxCents!)}`;
  }, [minCents, maxCents]);

  const feedQuery = trpc.listing.feed.useInfiniteQuery(
    {
      campusId: campus?.id ?? '',
      q: hasSearch ? debouncedSearch : undefined,
      category: category === 'all' ? undefined : category,
      minCents,
      maxCents,
      size: sizeVisible ? size : undefined,
      pickupToday: pickupToday && !archived ? true : undefined,
      sort,
      archived,
      limit: 20,
    },
    {
      enabled: !!campus,
      getNextPageParam: (last) => last.nextCursor,
      initialCursor: undefined as string | undefined,
    },
  );

  const items = useMemo(
    () => feedQuery.data?.pages.flatMap((p) => p.items) ?? ([] as FeedListing[]),
    [feedQuery.data],
  );

  const goToListing = useCallback((l: { id: string; title: string }) => router.push(listingPath(l) as never), [router]);

  // Right-swipe/save mutation for swipe mode. Mirrors listing/[id].tsx's
  // toggleSave usage, but always `saved: true` — a swipe-right never unsaves.
  const toggleSaveMutation = trpc.listing.toggleSave.useMutation({
    onSettled: (_data, _err, vars) => {
      utils.listing.saved.invalidate();
      utils.listing.byId.invalidate({ id: vars.id });
    },
    onError: (err) => Alert.alert('Could not save', err.message),
  });

  const onSwipeSave = useCallback(
    (item: ListingCardType) => {
      if (!requireAuth(browseHref(stateRef.current))) return false;
      toggleSaveMutation.mutate({ id: item.id, saved: true });
      return true;
    },
    [requireAuth, toggleSaveMutation],
  );

  // Keyed on the feed's inputs: any change remounts the deck at its first
  // card rather than leaving it at a stale index into a different list.
  const deckResetKey = useMemo(
    () =>
      JSON.stringify({
        campusId: campus?.id,
        q: hasSearch ? debouncedSearch : undefined,
        category,
        minCents,
        maxCents,
        size: sizeVisible ? size : undefined,
        pickupToday,
        sort,
        archived,
      }),
    [campus?.id, hasSearch, debouncedSearch, category, minCents, maxCents, sizeVisible, size, pickupToday, sort, archived],
  );

  // The campus name is identity, so it scrolls away with the content. Search
  // and the filter row are controls: they stay pinned above the grid, because
  // in an infinite feed a filter you have to scroll back up to reach is a
  // filter people stop using.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feedQuery;
  // Stable so the deck's near-end effect doesn't re-fire (and re-request a
  // page that just failed) on every render.
  // The ref closes the gap the flags leave: onEndReached can fire twice before
  // a re-render flips isFetchingNextPage, and fetchNextPage cancels and
  // restarts an in-flight request by default.
  const loadingMoreRef = useRef(false);
  const loadMore = useCallback(() => {
    if (loadingMoreRef.current || !hasNextPage || isFetchingNextPage) return;
    loadingMoreRef.current = true;
    fetchNextPage().finally(() => {
      loadingMoreRef.current = false;
    });
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Scroll position. Tab screens stay mounted under a pushed listing, but on
  // web the hidden screen's scroller can come back at 0, so remember the
  // offset (a ref: no re-renders while scrolling) and restore it on focus.
  const listRef = useRef<FlatList<FeedListing>>(null);
  const scrollOffset = useRef(0);
  const onScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number } } }) => {
    scrollOffset.current = e.nativeEvent.contentOffset.y;
  }, []);
  useFocusEffect(
    useCallback(() => {
      const y = scrollOffset.current;
      if (y <= 0) return;
      const handle = requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: y, animated: false }));
      return () => cancelAnimationFrame(handle);
    }, []),
  );
  // A different feed (new filters/search) or column count starts at the top.
  useEffect(() => {
    scrollOffset.current = 0;
  }, [deckResetKey, numColumns]);

  const onRefresh = useCallback(() => {
    feedQuery.refetch();
  }, [feedQuery.refetch]);
  const renderItem = useCallback(
    ({ item }: { item: FeedListing }) => (
      <GridCell
        item={item}
        maxWidth={`${(100 / numColumns).toFixed(4)}%` as `${number}%`}
        inset={numColumns === 1}
        onOpen={goToListing}
      />
    ),
    [numColumns, goToListing],
  );

  const controlsBlock = (
    <View style={styles.controls}>
      <View style={styles.searchRow}>
        <View style={styles.searchBarFlex}>
          <SearchBar value={searchInput} onChangeText={setSearchInput} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Saved items"
          onPress={() => router.push('/saved')}
          hitSlop={8}
          style={({ pressed }) => [styles.viewToggle, pressed && styles.viewTogglePressed]}
        >
          <Heart size={20} color={colors.accent} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={viewMode === 'grid' ? 'Switch to swipe view' : 'Switch to grid view'}
          onPress={() => patch({ view: viewMode === 'grid' ? 'swipe' : 'grid' })}
          hitSlop={8}
          style={({ pressed }) => [styles.viewToggle, pressed && styles.viewTogglePressed]}
        >
          {viewMode === 'grid' ? (
            <Layers size={20} color={colors.accent} />
          ) : (
            <LayoutGrid size={20} color={colors.accent} />
          )}
        </Pressable>
        <AccountButton />
      </View>
      <View style={styles.filterWrap}>
        <FilterBar
          category={category}
          onCategoryChange={handleCategoryChange}
          sort={sort}
          onToggleHottest={() => patch({ sort: sort === 'hot' ? 'new' : 'hot' })}
          archived={archived}
          onToggleArchive={() => patch({ archived: !archived })}
          pickupToday={pickupToday}
          onTogglePickupToday={() => patch({ pickupToday: !pickupToday })}
          priceLabel={priceLabel}
          priceActive={minCents !== undefined || maxCents !== undefined}
          onPressPrice={() => setPriceSheetOpen(true)}
          sizeVisible={sizeVisible}
          sizeLabel={size ?? 'Size'}
          sizeActive={!!size}
          onPressSize={() => setSizeSheetOpen(true)}
        />
      </View>
    </View>
  );

  const headerBlock = (
    <View style={styles.header}>
      <View style={styles.brandRow}>
        <Logo variant="wordmark" width={104} />
        {campus?.name ? <Text variant="heading">{campus.name}</Text> : null}
        {campus?.isDemo ? (
          <Text variant="caption" color="inkFaint" style={styles.demoNote}>
            Demo campus: listings and spots are for demonstration only
          </Text>
        ) : null}
      </View>
      <Text variant="bodySm" color="inkMuted">
        {archived
          ? "The Archive: listings past their 24 hours. They're still here: pick a time and place, and the seller accepts or declines."
          : "Buy and sell the same day. Get cash for things you don't use, or buy something at a college discount."}
      </Text>
      {/* The empty live feed has its own Bounties prompt, so don't show two. */}
      {archived || (feedQuery.isSuccess && items.length === 0 && !hasSearch && !filtersActive) ? null : (
        <BountiesBrowseCard />
      )}
      {feedQuery.isError && items.length > 0 ? <RefetchBanner onRetry={() => feedQuery.refetch()} /> : null}
    </View>
  );

  let body: React.ReactNode;
  if (!campus && campusQuery.isPending) {
    body = (
      <View style={styles.bodyPad}>
        {headerBlock}
        <BrowseGridSkeleton numColumns={numColumns} />
      </View>
    );
  } else if (campusQuery.isError) {
    body = (
      <View style={styles.bodyPad}>
        {headerBlock}
        <ErrorState message={campusQuery.error.message} onRetry={() => campusQuery.refetch()} />
      </View>
    );
  } else if (feedQuery.isPending) {
    body = (
      <View style={styles.bodyPad}>
        {headerBlock}
        <BrowseGridSkeleton numColumns={numColumns} />
      </View>
    );
  } else if (feedQuery.isError && items.length === 0) {
    body = (
      <View style={styles.bodyPad}>
        {headerBlock}
        <ErrorState message={feedQuery.error.message} onRetry={() => feedQuery.refetch()} />
      </View>
    );
  } else if (viewMode === 'swipe') {
    body = (
      <SwipeDeck
        key={deckResetKey}
        items={items}
        onOpen={goToListing}
        onSave={onSwipeSave}
        onNearEnd={loadMore}
        hasMore={!!feedQuery.hasNextPage}
        isFetchingMore={feedQuery.isFetchingNextPage}
        onSwitchToGrid={() => patch({ view: 'grid' })}
      />
    );
  } else {
    body = (
      <FlatList
        // key includes numColumns: FlatList cannot change numColumns without
        // remounting — React Native throws a warning and renders incorrectly
        // if numColumns changes on an existing instance. The key forces a
        // clean remount when the window is resized across a breakpoint.
        key={`grid-${numColumns}`}
        ref={listRef}
        data={items}
        keyExtractor={keyExtractor}
        numColumns={numColumns}
        // columnWrapperStyle is only valid with 2+ columns; the single phone
        // column gets its side padding from each cell instead (GridCell inset).
        columnWrapperStyle={numColumns > 1 ? styles.gridRow : undefined}
        contentContainerStyle={styles.gridContent}
        ListHeaderComponent={headerBlock}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl
            refreshing={feedQuery.isRefetching && !feedQuery.isFetchingNextPage}
            onRefresh={onRefresh}
            tintColor={colors.accent}
          />
        }
        // Threshold is in viewport lengths: start the next page ~2 screens
        // before the end so it has landed by the time you get there.
        onEndReachedThreshold={2}
        onEndReached={loadMore}
        onScroll={onScroll}
        scrollEventThrottle={32}
        keyboardDismissMode="on-drag"
        // Counts are rows (numColumns cells each). No getItemLayout: row
        // height is photo (width-dependent 4:5) + text lines + like/share row
        // + up to two comments, so a fixed
        // guess would be wrong and cause jumps; memoized cells keep a wide
        // window cheap instead.
        initialNumToRender={5}
        maxToRenderPerBatch={6}
        updateCellsBatchingPeriod={40}
        windowSize={11}
        removeClippedSubviews={Platform.OS === 'android'}
        ListFooterComponent={
          feedQuery.isFetchingNextPage ? (
            <View style={styles.footerLoading}>
              <BrowseGridSkeleton numColumns={numColumns} rows={1} />
            </View>
          ) : feedQuery.isFetchNextPageError ? (
            <View style={styles.footerNote}>
              <Text variant="body" color="inkMuted" style={styles.footerText}>
                Couldn&apos;t load more.
              </Text>
              <Button title="Try again" variant="secondary" onPress={loadMore} />
            </View>
          ) : !feedQuery.hasNextPage && items.length > 0 ? (
            <View style={styles.footerNote}>
              <Text variant="label" color="inkMuted" style={styles.footerText}>
                {archived
                  ? `That's everything in the ${campus?.name ?? 'campus'} Archive.`
                  : `That's everything on ${campus?.name ?? 'campus'} right now.`}
              </Text>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.padHorizontal}>
            {/* Empty live feed: point people at selling, Bounties first. */}
            {!hasSearch && !filtersActive && !archived ? (
              <EmptyFeedSell onSeeArchive={() => patch({ archived: true })} />
            ) : (
              <EmptyState
                icon={<Search size={40} color={colors.inkFaint} />}
                title={hasSearch ? `No results for "${debouncedSearch}"` : archived ? 'Nothing in the Archive' : 'No matches'}
                body={
                  hasSearch || filtersActive
                    ? 'Try widening your search or filters.'
                    : 'Check back soon — new items get posted often.'
                }
                actionLabel={hasSearch || filtersActive ? 'Clear filters' : undefined}
                onAction={hasSearch || filtersActive ? clearFiltersAndSearch : undefined}
              />
            )}
          </View>
        }
      />
    );
  }

  return (
    <Screen padded={false} maxWidth={BROWSE_MAX_WIDTH}>
      {/* Signed-out web visitors can look around; anything else needs the waitlist. */}
      {Platform.OS === 'web' && status === 'signedOut' ? (
        <View style={styles.guestBar}>
          <Text variant="small" color="inkMuted" style={styles.guestText}>
            Dibbs is opening at UArizona soon. Leave your email and we’ll tell you when you can buy and sell.
          </Text>
          <TextLink href="/welcome" variant="small">Join the waitlist</TextLink>
        </View>
      ) : null}
      {controlsBlock}
      {body}
      <PriceFilterSheet
        visible={priceSheetOpen}
        onClose={() => setPriceSheetOpen(false)}
        minCents={minCents}
        maxCents={maxCents}
        onApply={(min, max) => patch({ minCents: min ?? null, maxCents: max ?? null })}
      />
      <SizeFilterSheet
        visible={sizeSheetOpen}
        onClose={() => setSizeSheetOpen(false)}
        options={sizeOptions}
        selected={size}
        onSelect={(next) => patch({ size: next ?? null })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  bodyPad: { flex: 1 },
  guestBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.md,
    paddingHorizontal: space.lg,
    backgroundColor: colors.accentSoft,
  },
  guestText: { flexShrink: 1, flexBasis: 260, paddingVertical: space.sm },
  padHorizontal: { paddingHorizontal: space.lg },
  brandRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm },
  header: { paddingTop: space.xs, paddingBottom: space.sm, paddingHorizontal: space.lg },
  demoNote: { flexShrink: 1 },
  controls: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    backgroundColor: colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  filterWrap: { marginTop: space.md },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  searchBarFlex: { flex: 1 },
  viewToggle: {
    width: minTouchHeight,
    height: minTouchHeight,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: colors.accentSoft,
  },
  viewTogglePressed: { opacity: 0.85 },
  gridRow: { gap: space.md, paddingHorizontal: space.lg },
  gridContent: { gap: space.md, paddingBottom: space.xxl },
  // flex:1 lets cells share the row equally. maxWidth is applied inline as
  // `1/numColumns %` so a lone last-row cell never stretches to full width.
  // The static 50% is gone — see the renderItem inline style above.
  gridCell: { flex: 1 },
  cellInset: { paddingHorizontal: space.lg },
  footerLoading: { paddingTop: space.md },
  footerNote: { alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.lg },
  footerText: { textAlign: 'center' },
});
