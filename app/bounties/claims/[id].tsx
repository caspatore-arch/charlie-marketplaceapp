/**
 * One booked bounty (route `/bounties/claims/[id]`): when, where, status, and
 * cancel. Private to the seller and Dibbs staff; the server says NOT_FOUND to
 * anyone else.
 */
import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Divider } from '@/components/ui/Divider';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { DemoBadge } from '@/components/DemoBadge';
import { ServerErrorNote } from '@/components/offers/ServerErrorNote';
import { exactMeetupTime, zoneAbbreviation } from '@/components/booking/time';
import { DEMO_NOTE, PAYMENT_RULE, PRICE_RULE, claimStatusCopy } from '@/components/bounties/copy';
import { InspectionNote } from '@/components/bounties/InspectionNote';
import { CONDITION_LABELS } from '@/constants/campus';
import { space } from '@/constants/theme';
import { useAuth, useRequireAuth } from '@/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import { formatPrice } from '@/utils/format';

export default function BountyClaimScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { status } = useAuth();
  const requireAuth = useRequireAuth();
  const utils = trpc.useUtils();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (status === 'signedOut' && id) requireAuth(`/bounties/claims/${id}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, id]);

  const query = trpc.bounty.claimById.useQuery({ id }, { enabled: status === 'signedIn' && !!id });
  const cancel = trpc.bounty.cancelClaim.useMutation({
    onSuccess: () => {
      setConfirming(false);
      void utils.bounty.invalidate();
    },
    onError: () => void utils.bounty.claimById.invalidate({ id }),
  });

  if (!query.data) {
    return (
      <Screen scroll>
        <Stack.Screen options={{ title: 'Your booking' }} />
        {query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
        ) : (
          <View style={styles.skeletons}>
            <Skeleton height={72} />
            <Skeleton height={160} />
          </View>
        )}
      </Screen>
    );
  }

  const c = query.data;
  const copy = claimStatusCopy(c.status);
  const zone = zoneAbbreviation(c.timezone);
  const note = [...c.timeline].reverse().find((e) => e.actor === 'staff' && e.message)?.message;
  // Only staff are sent these: a team email about this booking never went out.
  const emailProblem = c.timeline.find((e) => e.actor === 'system' && e.message)?.message;

  return (
    <Screen scroll contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: c.seller ? 'Bounty claim' : 'Your booking' }} />
      <View style={styles.head}>
        <View style={styles.badges}>
          <Badge kind="status" label={copy.label} tone={copy.tone} />
          <DemoBadge visible={c.bounty.isDemo} />
        </View>
        <Text variant="title" accessibilityRole="header">
          {c.bounty.title}
        </Text>
        <Text variant="body" color="inkMuted">
          {copy.body}
        </Text>
        {note ? <Text variant="body">{`From Dibbs: ${note}`}</Text> : null}
        {emailProblem ? (
          <Text variant="bodySm" color="danger" accessibilityRole="alert">
            {emailProblem}
          </Text>
        ) : null}
      </View>

      <Card style={styles.card}>
        <Row label="When" value={exactMeetupTime(c.meetupStartsAt, c.timezone)} sub={zone ? `Campus time (${zone})` : undefined} />
        {c.spot ? <Row label="Where" value={c.spot.name} sub={c.spot.description} /> : null}
        <Divider />
        {c.paidCents != null ? (
          <Row
            label="Dibbs paid"
            value={formatPrice(c.paidCents)}
            sub={c.paidCents < c.priceCents ? `Lowered at inspection from ${formatPrice(c.priceCents)}` : undefined}
          />
        ) : (
          <Row label="Dibbs pays up to" value={formatPrice(c.priceCents)} />
        )}
        <Row label="Condition you gave" value={CONDITION_LABELS[c.condition]} sub={c.note ?? undefined} />
        {c.seller ? <Row label="Seller" value={c.seller.displayName} /> : null}
      </Card>

      {c.status === 'booked' ? (
        <>
          <View style={styles.section}>
            <Text variant="heading" accessibilityRole="header">
              Bring it like this
            </Text>
            <Text variant="body">{c.bounty.accepts}</Text>
            <InspectionNote />
            <Text variant="bodySm" color="inkMuted">
              {`${PRICE_RULE} ${PAYMENT_RULE}`}
            </Text>
            {c.bounty.isDemo ? (
              <Text variant="caption" color="demo">
                {DEMO_NOTE}
              </Text>
            ) : null}
          </View>
          {c.directionsUrl ? (
            <Button title="Directions" variant="secondary" onPress={() => void Linking.openURL(c.directionsUrl!)} />
          ) : null}
        </>
      ) : null}

      <ServerErrorNote error={cancel.error} />
      {c.canCancel ? (
        confirming ? (
          <View style={styles.section}>
            <Text variant="body">Cancel this meetup? The time opens up for someone else.</Text>
            <Button
              title="Yes, cancel it"
              variant="danger"
              onPress={() => cancel.mutate({ id: c.id })}
              loading={cancel.isPending}
            />
            <Button title="Keep it" variant="ghost" onPress={() => setConfirming(false)} disabled={cancel.isPending} />
          </View>
        ) : (
          <Button title="Cancel meetup" variant="ghost" onPress={() => setConfirming(true)} />
        )
      ) : null}
      {c.status !== 'booked' ? (
        <Button title="See other bounties" variant="secondary" onPress={() => router.dismissTo('/bounties')} />
      ) : null}
    </Screen>
  );
}

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}${sub ? `. ${sub}` : ''}`}>
      <Text variant="caption" color="inkMuted">
        {label}
      </Text>
      <Text variant="heading">{value}</Text>
      {sub ? (
        <Text variant="caption" color="inkMuted">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  skeletons: { gap: space.md, paddingTop: space.lg },
  content: { gap: space.xl, paddingTop: space.lg, paddingBottom: space.huge },
  head: { gap: space.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: { gap: space.md },
  section: { gap: space.sm },
  row: { gap: 2 },
});
