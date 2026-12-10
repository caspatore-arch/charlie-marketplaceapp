/**
 * One bounty (route `/bounties/[id]`): the price, what Dibbs accepts, how it
 * works, and "I have this", which opens the three booking steps (ClaimFlow).
 */
import React from 'react';
import { useUrlParam } from '@/hooks/useUrlParam';
import { StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { DemoBadge } from '@/components/DemoBadge';
import { CampusEmailVerify } from '@/components/auth/CampusEmailVerify';
import { ClaimFlow } from '@/components/bounties/ClaimFlow';
import { NoHours } from '@/components/bounties/NoHours';
import { DEMO_NOTE, HOW_IT_WORKS, NO_HOURS, PAYMENT_RULE, PRICE_RULE } from '@/components/bounties/copy';
import { InspectionNote } from '@/components/bounties/InspectionNote';
import { CATEGORY_LABELS, CONDITION_LABELS } from '@/constants/campus';
import { colors, radius, space } from '@/constants/theme';
import { useAuth, useRequireAuth } from '@/hooks/useAuth';
import { resolveMediaUrl, trpc } from '@/lib/trpc';
import { formatPrice } from '@/utils/format';

export default function BountyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, status } = useAuth();
  const requireAuth = useRequireAuth();
  // `?step=1|2|3` opens the booking steps (ClaimFlow keeps the step number);
  // signed out, the address alone shows the button, never the steps.
  const [stepParam, setStepParam] = useUrlParam('step', ['none', '1', '2', '3'] as const, 'none');
  const booking = stepParam !== 'none';

  const bounty = trpc.bounty.byId.useQuery({ id }, { enabled: !!id });
  const slots = trpc.bounty.slots.useQuery({ bountyId: id }, { enabled: !!id });
  const mine = trpc.bounty.myClaims.useQuery(undefined, { enabled: status === 'signedIn' && !!user?.canPost });
  const myClaim = mine.data?.find((c) => c.bountyId === id && c.status === 'booked');

  if (bounty.isPending) {
    return (
      <Screen scroll>
        <Stack.Screen options={{ title: 'Bounty' }} />
        <View style={styles.skeletons}>
          <Skeleton height={72} />
          <Skeleton height={120} />
          <Skeleton height={120} />
        </View>
      </Screen>
    );
  }
  if (!bounty.data) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Bounty' }} />
        <ErrorState message={bounty.error?.message ?? 'We couldn’t load that bounty.'} onRetry={() => bounty.refetch()} />
      </Screen>
    );
  }

  const b = bounty.data;
  const openBooking = () => {
    if (!requireAuth(`/bounties/${b.id}`)) return;
    setStepParam('1');
  };

  let action: React.ReactNode;
  if (myClaim) {
    action = (
      <View style={styles.section}>
        <Text variant="body">You’ve booked a meetup for this.</Text>
        <Button
          title="See your booking"
          size="lg"
          onPress={() => router.push({ pathname: '/bounties/claims/[id]', params: { id: myClaim.id } })}
        />
      </View>
    );
  } else if (!b.isOpen) {
    action = <Notice text="Dibbs isn’t buying this right now." />;
  } else if (b.isFilled) {
    action = <Notice text="Dibbs has all of these it needs for now." />;
  } else if (slots.isPending) {
    action = <Skeleton height={52} />;
  } else if (!slots.data) {
    action = <ErrorState message={slots.error.message} onRetry={() => slots.refetch()} />;
  } else if (!booking && slots.data.spots.length === 0) {
    action = <NoHours text={NO_HOURS} />;
  } else if (!booking && slots.data.slots.length === 0) {
    action = <NoHours text="Every meetup time is taken right now." />;
  } else if (!booking || !user) {
    action = <Button title="I have this" size="lg" onPress={openBooking} />;
  } else if (user.postingStatus === 'blocked') {
    action = <Notice text="Your account can’t buy, sell or post right now. Contact support." />;
  } else if (!user.canPost) {
    action = (
      <View style={styles.section}>
        <Text variant="heading">Verify your campus email to book</Text>
        <CampusEmailVerify
          showExplainer={false}
          onDone={() => undefined}
          onSkip={() => setStepParam('none')}
          skipLabel="Not now"
          doneLabel="Continue"
        />
      </View>
    );
  } else {
    return (
      <>
        <Stack.Screen options={{ title: 'Book a meetup' }} />
        <ClaimFlow
          bounty={b}
          onCancel={() => setStepParam('none')}
          onBooked={(claimId) => {
            setStepParam('none');
            router.push({ pathname: '/bounties/claims/[id]', params: { id: claimId } });
          }}
        />
      </>
    );
  }

  return (
    <Screen scroll contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: 'Bounty' }} />
      {b.imageUrl ? (
        <Image source={{ uri: resolveMediaUrl(b.imageUrl) }} style={styles.image} contentFit="cover" />
      ) : null}
      <View style={styles.head}>
        <Text variant="title" accessibilityRole="header">
          {b.title}
        </Text>
        <View style={styles.badges}>
          <Text variant="caption" color="inkMuted">
            {`${CATEGORY_LABELS[b.category]} · ${CONDITION_LABELS[b.minCondition]} or better`}
          </Text>
          <DemoBadge visible={b.isDemo} />
        </View>
      </View>

      <Card style={styles.priceCard}>
        <Text variant="caption" color="accentInk">
          Dibbs pays up to
        </Text>
        <Text variant="display" color="accentInk">
          {formatPrice(b.priceCents)}
        </Text>
        <Text variant="bodySm" color="accentInk">
          {`${PRICE_RULE} ${PAYMENT_RULE}`}
        </Text>
        {b.remaining != null && b.remaining > 0 ? (
          <Text variant="caption" color="accentInk">
            {`Looking for ${b.remaining} more.`}
          </Text>
        ) : null}
        {b.isDemo ? (
          <Text variant="caption" color="demo">
            {DEMO_NOTE}
          </Text>
        ) : null}
      </Card>

      <InspectionNote />

      {booking ? null : (
        <>
          <View style={styles.section}>
            <Text variant="heading" accessibilityRole="header">
              What we accept
            </Text>
            <Text variant="body">{b.accepts}</Text>
            <Text variant="bodySm" color="inkMuted">
              {b.description}
            </Text>
          </View>
          <View style={styles.section}>
            <Text variant="heading" accessibilityRole="header">
              How it works
            </Text>
            {HOW_IT_WORKS.map((line, i) => (
              <Text key={line} variant="bodySm" color="inkMuted">
                {`${i + 1}. ${line}`}
              </Text>
            ))}
          </View>
        </>
      )}

      {action}
    </Screen>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <Card style={styles.notice}>
      <Text variant="body">{text}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  skeletons: { gap: space.md, paddingTop: space.lg },
  content: { gap: space.xl, paddingTop: space.lg, paddingBottom: space.huge },
  image: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg, backgroundColor: colors.surfaceMuted },
  head: { gap: space.xs },
  badges: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  priceCard: { gap: space.xs, backgroundColor: colors.accentSoft },
  section: { gap: space.sm },
  notice: { backgroundColor: colors.tint },
});
