/**
 * Staff: booked meetups, soonest first, with the four ways one can end. Every
 * action sends the version on screen, so two staff members can't both act.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { TextLink } from '@/components/ui/TextLink';
import { ServerErrorNote } from '@/components/offers/ServerErrorNote';
import { parseDollarsToCents, shortWhen } from '@/components/booking/time';
import { claimStatusCopy } from '@/components/bounties/copy';
import { CONDITION_LABELS } from '@/constants/campus';
import { colors, space } from '@/constants/theme';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/types';
import { formatPrice } from '@/utils/format';

type Row = RouterOutputs['bountyStaff']['claims'][number];
type ActionType = 'complete_paid' | 'decline_at_inspection' | 'no_show' | 'cancel';

const POLL_MS = 60_000;

const ACTIONS: Record<ActionType, { button: string; ask: (r: Row) => string; confirm: string; needsReason: boolean }> = {
  complete_paid: {
    button: 'Bought it and paid',
    ask: (r) =>
      `Confirm you have the item and paid ${r.sellerName} in person. If it needed a lower price after you checked it, change the amount and say why.`,
    confirm: 'Yes, I paid them',
    needsReason: false,
  },
  decline_at_inspection: {
    button: 'Didn’t match',
    ask: () => 'Why aren’t you buying it? The seller sees this.',
    confirm: 'Don’t buy it',
    needsReason: true,
  },
  no_show: {
    button: 'No-show',
    ask: (r) => `Record that ${r.sellerName} didn’t show up?`,
    confirm: 'Record no-show',
    needsReason: false,
  },
  cancel: {
    button: 'Cancel',
    ask: () => 'Why is Dibbs cancelling? The seller sees this.',
    confirm: 'Cancel the meetup',
    needsReason: true,
  },
};

export function ClaimsSection({ highlightId }: { highlightId?: string }) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const [filter, setFilter] = useState<'upcoming' | 'closed'>('upcoming');
  const query = trpc.bountyStaff.claims.useQuery({ filter }, { refetchInterval: isFocused ? POLL_MS : false });
  // The booking an email linked to goes first. If it has since been cancelled
  // or finished it isn't in this list, so offer to open it directly.
  const rows = [...(query.data ?? [])].sort((a, b) => Number(b.id === highlightId) - Number(a.id === highlightId));
  const linkedElsewhere = highlightId && filter === 'upcoming' && query.data && !rows.some((r) => r.id === highlightId);

  return (
    <View style={styles.wrap}>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Filter claims">
        <Chip label="Upcoming" selected={filter === 'upcoming'} onPress={() => setFilter('upcoming')} />
        <Chip label="Done" selected={filter === 'closed'} onPress={() => setFilter('closed')} />
      </View>
      {linkedElsewhere ? (
        <Button
          title="Open the booking from your email"
          variant="secondary"
          onPress={() => router.push({ pathname: '/bounties/claims/[id]', params: { id: highlightId } })}
        />
      ) : null}
      {query.isPending ? (
        <Skeleton height={140} />
      ) : !query.data ? (
        <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyState
          title={filter === 'upcoming' ? 'No meetups booked' : 'Nothing finished yet'}
          body={filter === 'upcoming' ? 'Booked bounties show up here. Post hours so students can book.' : undefined}
        />
      ) : (
        rows.map((row) => <ClaimCard key={row.id} row={row} fromEmail={row.id === highlightId} />)
      )}
    </View>
  );
}

function ClaimCard({ row, fromEmail }: { row: Row; fromEmail: boolean }) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [pending, setPending] = useState<ActionType | null>(null);
  const [message, setMessage] = useState('');
  const [paid, setPaid] = useState(String(row.priceCents / 100));
  const act = trpc.bountyStaff.act.useMutation({
    onSettled: () => {
      void utils.bountyStaff.invalidate();
      void utils.bounty.invalidate();
    },
  });
  const copy = claimStatusCopy(row.status);
  const chosen = pending ? ACTIONS[pending] : null;
  const text = message.trim();
  // Paying: the amount can only go down from the booked price, and a lower one needs a reason.
  const paidCents = parseDollarsToCents(paid);
  const paidOk = !!paidCents && paidCents > 0 && paidCents <= row.priceCents;
  const lowered = paidOk && paidCents! < row.priceCents;
  const needsReason = pending === 'complete_paid' ? lowered : !!chosen?.needsReason;
  const canConfirm = pending === 'complete_paid' ? paidOk && (!lowered || !!text) : !(chosen?.needsReason && !text);

  const run = () => {
    if (!pending) return;
    const action =
      pending === 'complete_paid'
        ? lowered
          ? { type: pending, paidCents: paidCents!, message: text }
          : { type: pending }
        : pending === 'no_show'
          ? { type: pending, message: text || undefined }
          : { type: pending, message: text };
    act.mutate({ claimId: row.id, expectedVersion: row.version, action }, { onSuccess: () => setPending(null) });
  };

  return (
    <Card style={[styles.card, fromEmail && styles.fromEmail]}>
      {fromEmail ? (
        <Text variant="caption" color="accent" weight="600">
          From your email
        </Text>
      ) : null}
      <View style={styles.top}>
        <Text variant="heading" style={styles.title}>
          {row.title}
        </Text>
        <Text variant="heading" color="accent">
          {formatPrice(row.paidCents ?? row.priceCents)}
        </Text>
      </View>
      {row.paidCents != null && row.paidCents < row.priceCents ? (
        <Text variant="caption" color="inkMuted">{`Lowered at inspection from ${formatPrice(row.priceCents)}`}</Text>
      ) : null}
      <Text variant="bodySm">{`${shortWhen(row.meetupStartsAt, row.timezone)} · ${row.spotName}`}</Text>
      <Text variant="caption" color="inkMuted">
        {`${row.sellerName} · says it’s ${CONDITION_LABELS[row.condition].toLowerCase()}${row.note ? ` · “${row.note}”` : ''}`}
      </Text>
      {row.status !== 'booked' ? (
        <View style={styles.chips}>
          <Badge kind="status" label={copy.label} tone={copy.tone} />
        </View>
      ) : null}
      <TextLink
        variant="small"
        onPress={() => router.push({ pathname: '/bounties/claims/[id]', params: { id: row.id } })}
        accessibilityLabel={`Details for ${row.title}`}
      >
        Details
      </TextLink>
      <ServerErrorNote error={act.error} />
      {row.status === 'booked' ? (
        chosen ? (
          <View style={styles.confirm}>
            <Text variant="bodySm">{chosen.ask(row)}</Text>
            {pending === 'complete_paid' ? (
              <Input
                label={`Amount paid ($), up to ${formatPrice(row.priceCents)}`}
                value={paid}
                onChangeText={setPaid}
                keyboardType="decimal-pad"
                error={paid && !paidOk ? `Enter an amount up to ${formatPrice(row.priceCents)}.` : undefined}
              />
            ) : null}
            {needsReason ? (
              <Input
                value={message}
                onChangeText={setMessage}
                maxLength={500}
                accessibilityLabel="Reason"
                placeholder={pending === 'complete_paid' ? 'Why the price was lowered' : 'Reason'}
              />
            ) : null}
            <Button
              title={chosen.confirm}
              variant={pending === 'complete_paid' ? 'primary' : 'danger'}
              onPress={run}
              loading={act.isPending}
              disabled={!canConfirm}
            />
            <Button title="Back" variant="ghost" onPress={() => setPending(null)} disabled={act.isPending} />
          </View>
        ) : (
          <View style={styles.chips}>
            {(Object.keys(ACTIONS) as ActionType[]).map((type) => (
              <Button
                key={type}
                title={ACTIONS[type].button}
                variant={type === 'complete_paid' ? 'primary' : 'secondary'}
                onPress={() => {
                  act.reset();
                  setMessage('');
                  setPaid(String(row.priceCents / 100));
                  setPending(type);
                }}
              />
            ))}
          </View>
        )
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: { gap: space.sm },
  fromEmail: { borderWidth: 2, borderColor: colors.accent },
  top: { flexDirection: 'row', gap: space.md },
  title: { flex: 1 },
  confirm: { gap: space.sm },
});
