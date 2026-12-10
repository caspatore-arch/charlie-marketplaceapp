/**
 * Profile screen, opened by the account icon in each tab's top corner.
 * Signed-out: sign-in CTA. Signed-in: a compact header (picture
 * with name and badges beside it, bio, follower counts, one "Edit profile &
 * settings" entry point), the trust block, a "Saved (N)" row, your Listings /
 * Posts (ProfileContent), the private Meetups & messages link, a "Send us
 * recommendations" email row, "My bounties" (plus "Bounties (staff)" for the buying team), a moderator
 * link when applicable, and (dev builds only) a "Switch test user" panel for
 * the three seeded identities in CONTRACT.md. Sign out and Close account live
 * in Settings.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { RefetchBanner } from '@/components/ui/RefetchBanner';
import { ErrorState } from '@/components/ui/ErrorState';
import { SavedLinkRow } from '@/components/profile/SavedLinkRow';
import { RecommendationsRow } from '@/components/profile/RecommendationsRow';
import { BountyLinkRows } from '@/components/bounties/BountyLinkRows';
import { InboxLinkRow } from '@/components/inbox/InboxLinkRow';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { ProfileContent, type ProfileContentTab } from '@/components/profile/ProfileContent';
import { FollowListPanel, type FollowDirection } from '@/components/profile/FollowListPanel';
import { useAvatarUpload } from '@/components/profile/useAvatarUpload';
import { TrustBlock } from '@/components/TrustSignals';
import { useAuth } from '@/hooks/useAuth';
import { useUrlSegment } from '@/hooks/useUrlSegment';
import { trpc } from '@/lib/trpc';
import { colors, space } from '@/constants/theme';
import { Settings } from 'lucide-react-native';

const PROFILE_TABS = ['listings', 'archive', 'posts', 'comments', 'followers', 'following'] as const;

const DEV_TEST_USERS = [
  { id: '00000000-0000-4000-8000-000000000001', label: 'Maya Test' },
  { id: '00000000-0000-4000-8000-000000000002', label: 'Jordan Test' },
  { id: '00000000-0000-4000-8000-000000000003', label: 'Sam Test' },
];

export default function ProfileScreen() {
  const { status, user, devSignIn } = useAuth();
  const router = useRouter();

  if (status === 'loading') {
    return (
      <Screen>
        <View style={styles.loadingWrap}>
          <Skeleton width={72} height={72} radius={36} />
          <Skeleton width={140} height={20} />
          <Skeleton width={200} height={14} />
        </View>
      </Screen>
    );
  }

  if (status === 'signedOut' || !user) {
    return (
      <Screen>
        <EmptyState
          title="Sign in to see your profile"
          body="Track your listings, saved items, and meetups once you're signed in."
          actionLabel="Sign in"
          onAction={() => router.push('/auth/sign-in')}
        />
        {process.env.EXPO_PUBLIC_DEV_LOGIN === '1' ? (
          <DevSwitchUser onSelect={devSignIn} />
        ) : null}
      </Screen>
    );
  }

  return <SignedInProfile userId={user.id} displayName={user.displayName} onDevSignIn={devSignIn} />;
}

function SignedInProfile({
  userId,
  displayName,
  onDevSignIn,
}: {
  userId: string;
  displayName: string;
  onDevSignIn: (id: string) => Promise<void>;
}) {
  const router = useRouter();
  const meQuery = trpc.auth.me.useQuery();
  const selfQuery = trpc.user.byId.useQuery({ id: userId });
  const trustQuery = trpc.user.trustSummary.useQuery({ id: userId });
  const savedQuery = trpc.listing.saved.useQuery();
  const isModeratorQuery = trpc.moderation.isModerator.useQuery();
  const avatar = useAvatarUpload();
  // The tab is the last path segment (/profile/archive). `followers` and
  // `following` open the people panel over the Listings tab; closing it goes
  // back to /profile/listings. An unknown segment shows Listings.
  const [segment, setSegment] = useUrlSegment('tab', PROFILE_TABS, 'listings');
  const openList: FollowDirection | null = segment === 'followers' || segment === 'following' ? segment : null;
  const contentTab: ProfileContentTab = segment === 'followers' || segment === 'following' ? 'listings' : segment;

  const me = selfQuery.data;
  const firstName = displayName.split(' ')[0] || displayName;

  return (
    <Screen scroll>
      <ProfileHeader
        displayName={displayName}
        avatarUrl={meQuery.data?.avatarUrl}
        campusName={meQuery.data?.campus?.name}
        bio={meQuery.data?.bio}
        campusEmailVerified={!!meQuery.data?.campusEmailVerifiedAt}
        approvedSeller={meQuery.data?.postingAccess === 'approved'}
        isDemo={!!meQuery.data?.isDemo}
        instagramHandle={me?.instagramHandle}
        contactPhone={me?.contactPhone}
        followerCount={me?.followerCount ?? 0}
        followingCount={me?.followingCount ?? 0}
        openList={openList}
        onToggleList={(d) => setSegment(openList === d ? 'listings' : d)}
        onChangePhoto={avatar.pick}
        uploading={avatar.uploading}
        uploadError={avatar.error}
        compact
        demoAccountLabel
        action={
          <Button
            title="Edit profile & settings"
            variant="secondary"
            icon={<Settings size={18} color={colors.accent} />}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Edit your profile and open settings"
          />
        }
      />

      {openList ? <FollowListPanel userId={userId} direction={openList} isSelf /> : null}

      {trustQuery.isPending ? (
        <Skeleton height={140} radius={20} style={styles.trustBlock} />
      ) : trustQuery.data ? (
        <>
          {trustQuery.isError ? <RefetchBanner onRetry={() => trustQuery.refetch()} /> : null}
          <TrustBlock summary={trustQuery.data} style={styles.trustBlock} />
        </>
      ) : (
        <View style={styles.trustBlock}>
          <ErrorState
            title="Couldn't load your activity"
            message="Your meetup history will show here once it loads."
            onRetry={() => trustQuery.refetch()}
          />
        </View>
      )}

      <SavedLinkRow count={savedQuery.data?.length} />

      <ProfileContent userId={userId} isSelf firstName={firstName} tab={contentTab} onTabChange={setSegment} />

      <View style={styles.inboxLink}>
        <InboxLinkRow />
        <Text variant="caption" color="inkMuted" style={styles.privateNote}>
          Your chats and meetups are private. Only you and the other person can see them.
        </Text>
      </View>

      <BountyLinkRows />

      <RecommendationsRow />

      {isModeratorQuery.data ? (
        <Button
          title="Open moderation queue"
          variant="secondary"
          onPress={() => router.push('/moderation')}
          style={styles.moderationButton}
          accessibilityLabel="Open moderation"
        />
      ) : null}

      {process.env.EXPO_PUBLIC_DEV_LOGIN === '1' ? (
        <DevSwitchUser onSelect={onDevSignIn} currentUserId={userId} />
      ) : null}
    </Screen>
  );
}

function DevSwitchUser({
  onSelect,
  currentUserId,
}: {
  onSelect: (id: string) => Promise<void>;
  currentUserId?: string;
}) {
  return (
    <View style={styles.devWrap}>
      <Text variant="label" color="inkMuted" style={styles.devTitle}>
        Switch test user (dev only)
      </Text>
      <View style={styles.devButtons}>
        {DEV_TEST_USERS.map((u) => (
          <Button
            key={u.id}
            title={u.id === currentUserId ? `${u.label} (current)` : u.label}
            variant={u.id === currentUserId ? 'primary' : 'secondary'}
            onPress={() => onSelect(u.id)}
            disabled={u.id === currentUserId}
            style={styles.devButton}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingWrap: { alignItems: 'center', gap: space.sm, paddingTop: space.huge },
  inboxLink: { marginTop: space.xl, marginBottom: space.sm },
  privateNote: { marginTop: space.sm, paddingHorizontal: space.xs },
  trustBlock: { marginBottom: space.xl },
  gridRow: { gap: space.md },
  gridContent: { gap: space.md },
  // maxWidth pins a lone cell to half the row. With numColumns={2} a flex:1
  // cell stretches to the full width whenever a row is short — one search
  // result rendered as a single giant card.
  gridCell: { flex: 1, maxWidth: '50%' },
  moderationButton: { marginTop: space.lg },
  devWrap: { marginTop: space.xxl, marginBottom: space.xxl },
  devTitle: { marginBottom: space.sm },
  devButtons: { gap: space.sm },
  devButton: { width: '100%' },
});
