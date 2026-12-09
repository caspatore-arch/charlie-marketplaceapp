/**
 * "I have this": condition, then a place and time when Dibbs staff are there,
 * then a plain-words confirmation. Only the server's open times are offered.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Divider } from '@/components/ui/Divider';
import { Input } from '@/components/ui/Input';
import { SpotPicker } from '@/components/SpotPicker';
import { ProposalTimePicker } from '@/components/reservation/ProposalTimePicker';
import { ServerErrorNote } from '@/components/offers/ServerErrorNote';
import { exactMeetupTime, zoneAbbreviation } from '@/components/booking/time';
import { NO_HOURS, PAYMENT_RULE, PRICE_RULE } from '@/components/bounties/copy';
import { CONDITIONS, CONDITION_LABELS, type Condition } from '@/constants/campus';
import { space } from '@/constants/theme';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/types';
import { formatPrice } from '@/utils/format';

export function ClaimFlow({
  bounty,
  open,
  onBooked,
  onCancel,
}: {
  bounty: RouterOutputs['bounty']['byId'];
  open: RouterOutputs['bounty']['slots'];
  onBooked: (claimId: string) => void;
  onCancel: () => void;
}) {
  const utils = trpc.useUtils();
  const claim = trpc.bounty.claim.useMutation();
  const [step, setStep] = useState<'pick' | 'confirm'>('pick');
  const [condition, setCondition] = useState<Condition | undefined>();
  const [note, setNote] = useState('');
  const [chosenSpotId, setSpotId] = useState<string | undefined>();
  const [startsAt, setStartsAt] = useState<string | undefined>();

  const eligible = CONDITIONS.slice(0, CONDITIONS.indexOf(bounty.minCondition) + 1);
  const spotId = chosenSpotId ?? (open.spots.length === 1 ? open.spots[0]!.id : undefined);
  const spot = open.spots.find((s) => s.id === spotId);
  const starts = useMemo(
    () => open.slots.filter((s) => s.spotId === spotId).map((s) => s.startsAt),
    [open.slots, spotId],
  );
  // A time someone else took drops out of the list, and so out of the pick.
  const pickedStart = startsAt && starts.some((d) => d.toISOString() === startsAt) ? startsAt : undefined;
  const ready = !!condition && !!spot && !!pickedStart;
  const zone = zoneAbbreviation(open.timezone);
  const price = formatPrice(bounty.priceCents);

  const book = () => {
    if (!ready) return;
    claim.mutate(
      {
        bountyId: bounty.id,
        condition: condition!,
        note: note.trim() || undefined,
        spotId: spot!.id,
        startsAt: new Date(pickedStart!),
        expectedPriceCents: bounty.priceCents,
      },
      {
        onSuccess: (result) => {
          void utils.bounty.invalidate();
          onBooked(result.id);
        },
        onError: () => {
          // The time, price or quantity may have changed under us.
          void utils.bounty.slots.invalidate({ bountyId: bounty.id });
          void utils.bounty.byId.invalidate({ id: bounty.id });
          setStep('pick');
        },
      },
    );
  };

  if (step === 'confirm' && ready) {
    return (
      <View style={styles.wrap}>
        <Text variant="title" accessibilityRole="header">
          Confirm your meetup
        </Text>
        <Card style={styles.card}>
          <Row label="Item" value={bounty.title} sub={`Condition: ${CONDITION_LABELS[condition!]}`} />
          <Divider />
          <Row label="Dibbs pays" value={price} />
          <Divider />
          <Row
            label="When"
            value={exactMeetupTime(pickedStart!, open.timezone)}
            sub={zone ? `Campus time (${zone})` : undefined}
          />
          <Row label="Where" value={spot!.name} sub={spot!.description} />
        </Card>
        <Text variant="body" color="inkMuted">
          {`${PRICE_RULE} ${PAYMENT_RULE}`}
        </Text>
        <Button title="Book this meetup" size="lg" onPress={book} loading={claim.isPending} />
        <Button title="Change something" variant="ghost" onPress={() => setStep('pick')} disabled={claim.isPending} />
      </View>
    );
  }

  const missing = !condition ? 'the condition' : !spot ? 'a place' : 'a time';

  return (
    <View style={styles.wrap}>
      <ServerErrorNote error={claim.error} />

      <View style={styles.section}>
        <Text variant="heading" accessibilityRole="header">
          What shape is it in?
        </Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Condition">
          {eligible.map((c) => (
            <Chip key={c} label={CONDITION_LABELS[c]} selected={condition === c} onPress={() => setCondition(c)} />
          ))}
        </View>
        <Text variant="caption" color="inkMuted">
          {`Dibbs buys this in ${CONDITION_LABELS[bounty.minCondition].toLowerCase()} condition or better.`}
        </Text>
        <Input
          label="Anything we should know? (optional)"
          value={note}
          onChangeText={setNote}
          maxLength={300}
          placeholder="e.g. Includes the shelf"
        />
      </View>

      {open.slots.length === 0 ? (
        <Text variant="body" color="inkMuted">
          {NO_HOURS}
        </Text>
      ) : (
        <>
          <View style={styles.section}>
            <Text variant="heading" accessibilityRole="header">
              Pick a place
            </Text>
            <SpotPicker
              spots={open.spots}
              selectedId={spotId}
              onSelect={(id) => {
                claim.reset();
                setSpotId(id);
              }}
            />
          </View>
          {spot ? (
            <View style={styles.section}>
              <Text variant="heading" accessibilityRole="header">
                Pick a time
              </Text>
              <Text variant="caption" color="inkMuted">
                {`When Dibbs staff are at ${spot.name}, in campus time${zone ? ` (${zone})` : ''}.`}
              </Text>
              <ProposalTimePicker
                key={spot.id}
                starts={starts}
                timeZone={open.timezone}
                selectedIso={pickedStart}
                onSelect={(iso) => {
                  claim.reset();
                  setStartsAt(iso);
                }}
              />
            </View>
          ) : null}
          <Button title="Review" size="lg" onPress={() => setStep('confirm')} disabled={!ready} />
          {!ready ? (
            <Text variant="caption" color="inkMuted" style={styles.hint}>
              {`Pick ${missing} to continue.`}
            </Text>
          ) : null}
        </>
      )}
      <Button title="Back" variant="ghost" onPress={onCancel} />
    </View>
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
  wrap: { gap: space.xl },
  card: { gap: space.md },
  section: { gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  row: { gap: 2 },
  hint: { textAlign: 'center', marginTop: -space.md },
});
