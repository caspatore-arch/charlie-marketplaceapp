/**
 * Listings / Posts / Comments tabs, identical on your profile and anyone else's.
 *
 * Deliberately no conversations here. Chats are private between two people:
 * nothing in this component, or in the queries behind it, takes a
 * conversation id or lists who someone talks to. Your own chats stay one tap
 * away on your own profile (InboxLinkRow), scoped to you on the server.
 */
import React from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '@/components/ui/Text';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ListingCard } from '@/components/ListingCard';
import { trpc } from '@/lib/trpc';
import { listingPath } from '@/lib/urls';
import { useNow } from '@/components/community/useNow';
import { Button } from '@/components/ui/Button';
import { formatPrice, formatRelative } from '@/utils/format';
import { colors, minTouchHeight, radius, space } from '@/constants/theme';

export const PROFILE_CONTENT_TABS = ['listings', 'archive', 'posts', 'comments'] as const;
export type ProfileContentTab = (typeof PROFILE_CONTENT_TABS)[number];
type Tab = ProfileContentTab;

const TABS: { key: Tab; label: string }[] = [
  { key: 'listings', label: 'Listings' },
  { key: 'archive', label: 'Archive' },
  { key: 'posts', label: 'Posts' },
  { key: 'comments', label: 'Comments' },
];

export function ProfileContent({
  userId,
  isSelf,
  firstName,
  tab: requestedTab,
  onTabChange,
}: {
  userId: string;
  isSelf: boolean;
  firstName: string;
  /** The selected tab; the screen keeps it in the address (/profile/archive). */
  tab: ProfileContentTab;
  onTabChange: (tab: ProfileContentTab) => void;
}) {
  const router = useRouter();
  const now = useNow();

  // Own profile reuses listing.mine (and filters to what is on offer);
  // someone else's reuses listing.bySeller.
  const mine = trpc.listing.mine.useQuery(undefined, { enabled: isSelf });
  const theirs = trpc.listing.bySeller.useQuery({ sellerId: userId }, { enabled: !isSelf });
  const listingsQuery = isSelf ? mine : theirs;
  const listings = isSelf
    ? (mine.data ?? []).filter((l) => l.status === 'active')
    : (theirs.data ?? []);

  // Archive (own profile only): unsold listings whose 24 hours ran out. The
  // stored status can lag the deadline briefly, so check expiresAt too. Sold
  // and removed listings never appear.
  const archived = isSelf
    ? (mine.data ?? []).filter(
        (l) =>
          l.status === 'expired' ||
          (l.status === 'active' && l.expiresAt != null && new Date(l.expiresAt).getTime() <= now),
      )
    : [];
  const tabs = isSelf ? TABS : TABS.filter((t) => t.key !== 'archive');
  // The archive is private to its owner: someone else's /user/<id>/archive shows Listings.
  const tab: Tab = tabs.some((t) => t.key === requestedTab) ? requestedTab : 'listings';

  const postsQuery = trpc.user.posts.useQuery({ userId }, { enabled: tab === 'posts' });
  const commentsQuery = trpc.user.comments.useQuery({ userId }, { enabled: tab === 'comments' });

  return (
    <View>
      {/* Equal-width tabs at the label size, so "Comments" never clips on a phone. */}
      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((t) => {
          const selected = tab === t.key;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onTabChange(t.key)}
              style={[styles.tab, selected && styles.tabSelected]}
            >
              <Text variant="label" weight="600" color={selected ? 'white' : 'accentInk'} numberOfLines={1}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.body}>
        {tab === 'listings' ? (
          listingsQuery.isPending ? (
            <Skeleton height={180} />
          ) : listingsQuery.isError ? (
            <ErrorState message={listingsQuery.error.message} onRetry={() => listingsQuery.refetch()} />
          ) : listings.length === 0 ? (
            <EmptyState
              title={isSelf ? 'Nothing for sale right now' : `${firstName} has nothing for sale right now`}
              body={
                isSelf
                  ? 'When you list something, it shows up here for everyone on campus.'
                  : 'Check back later, or ask on the community board.'
              }
            />
          ) : (
            <FlatList
              data={listings}
              keyExtractor={(item) => item.id}
              numColumns={2}
              scrollEnabled={false}
              columnWrapperStyle={styles.gridRow}
              contentContainerStyle={styles.gridContent}
              renderItem={({ item }) => (
                <View style={styles.gridCell}>
                  <ListingCard
                    listing={item}
                    onPress={() => router.push(listingPath(item) as never)}
                    showSeller={false}
                  />
                </View>
              )}
            />
          )
        ) : tab === 'archive' && isSelf ? (
          mine.isPending ? (
            <Skeleton height={120} />
          ) : mine.isError ? (
            <ErrorState message={mine.error.message} onRetry={() => mine.refetch()} />
          ) : archived.length === 0 ? (
            <EmptyState
              title="Nothing in your archive"
              body="Listings that don't sell in 24 hours land here, ready to repost."
            />
          ) : (
            <View style={styles.posts}>
              {archived.map((item) => (
                <Card key={item.id} style={styles.post}>
                  <Pressable accessibilityRole="button" onPress={() => router.push(listingPath(item) as never)}>
                    <Text variant="heading" numberOfLines={2}>
                      {item.title}
                    </Text>
                  </Pressable>
                  <Text variant="body" color="inkMuted">
                    {formatPrice(item.priceCents)} · Didn&apos;t sell in 24 hours
                  </Text>
                  <Button
                    title="Repost"
                    variant="secondary"
                    onPress={() => router.push(`/listing/${item.id}/edit`)}
                  />
                </Card>
              ))}
            </View>
          )
        ) : tab === 'comments' ? (
          commentsQuery.isPending ? (
            <Skeleton height={90} />
          ) : commentsQuery.isError ? (
            <ErrorState message={commentsQuery.error.message} onRetry={() => commentsQuery.refetch()} />
          ) : commentsQuery.data.length === 0 ? (
            <EmptyState
              title={isSelf ? "You haven't commented lately" : `${firstName} hasn't commented lately`}
              body="Comments live as long as the post they're on, so this fills up whenever someone joins a conversation."
            />
          ) : (
            <View style={styles.posts}>
              {commentsQuery.data.map((c) => (
                <Card key={c.id} style={styles.post}>
                  <Text variant="caption" color="inkFaint" numberOfLines={2}>
                    On: {c.postExcerpt}
                  </Text>
                  <Text variant="body" style={styles.postBody}>
                    {c.body}
                  </Text>
                  <View style={styles.postTop}>
                    <Text variant="caption" color="inkFaint">
                      {formatRelative(c.createdAt)}
                    </Text>
                    {c.score !== 0 ? (
                      <Text variant="caption" color="inkMuted">
                        {c.score} {Math.abs(c.score) === 1 ? 'point' : 'points'}
                      </Text>
                    ) : null}
                  </View>
                </Card>
              ))}
            </View>
          )
        ) : postsQuery.isPending ? (
          <Skeleton height={110} />
        ) : postsQuery.isError ? (
          <ErrorState message={postsQuery.error.message} onRetry={() => postsQuery.refetch()} />
        ) : postsQuery.data.length === 0 ? (
          <EmptyState
            title={isSelf ? "You haven't posted lately" : `${firstName} hasn't posted lately`}
            body="Posts you make in Community show up here and stay until you delete them."
          />
        ) : (
          <View style={styles.posts}>
            {postsQuery.data.map((post) => (
              <Card key={post.id} style={styles.post}>
                <View style={styles.postTop}>
                  <Badge
                    kind="status"
                    label={post.kind === 'buying' ? 'Looking to buy' : 'Selling'}
                    tone={post.kind === 'buying' ? 'warning' : 'success'}
                  />
                  <Text variant="caption" color="inkFaint">
                    {formatRelative(post.createdAt)}
                  </Text>
                </View>
                <Text variant="body" style={styles.postBody}>
                  {post.body}
                </Text>
                {post.score !== 0 ? (
                  <Text variant="caption" color="inkMuted">
                    {post.score} {Math.abs(post.score) === 1 ? 'point' : 'points'}
                  </Text>
                ) : null}
              </Card>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: 4, gap: 4 },
  tab: {
    flex: 1,
    minHeight: minTouchHeight - 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    paddingHorizontal: space.xs,
  },
  tabSelected: { backgroundColor: colors.accent },
  body: { marginTop: space.lg },
  gridRow: { gap: space.md },
  gridContent: { gap: space.md },
  // maxWidth pins a lone cell to half the row (see the other grids).
  gridCell: { flex: 1, maxWidth: '50%' },
  posts: { gap: space.md },
  post: { gap: space.sm },
  postTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  postBody: { lineHeight: 22 },
});

export default ProfileContent;
