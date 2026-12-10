/**
 * "I have this", in three steps: the item, the time and meeting place, then a
 * plain-words confirmation. Step 2 follows the Sell flow's layout (section
 * labels, spot picker, time chips, errors shown after you try to continue), but
 * only the server's open staff times can be picked.
 */
import React, { useMemo, useState } from 'react';
import { useUrlParam } from '@/hooks/useUrlParam';
import { StyleSheet, View } from 'react-native';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Divider } from '@/components/ui/Divider';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { DemoBadge } from '@/components/DemoBadge';
import { SpotPicker } from '@/components/SpotPicker';
import { ServerErrorNote } from '@/components/offers/ServerErrorNote';
import { exactMeetupTime, zoneAbbreviation } from '@/components/booking/time';
import { NoHours } from '@/components/bounties/NoHours';
import { SlotChooser } from '@/components/bounties/SlotChooser';
import { DEMO_NOTE, NO_HOURS, PAYMENT_RULE, PRICE_RULE } from '@/components/bounties/copy';
import { InspectionNote } from '@/components/bounties/InspectionNote';
import { CONDITIONS, CONDITION_LABELS, type Condition } from '@/constants/campus';
import { colors, radius, space } from '@/constants/theme';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/types';
import { formatPrice } from '@/utils/format';

const STEPS = ['Your item', 'Time and meeting place', 'Review and confirm'];

export function ClaimFlow({
  bounty,
  onBooked,
  onCancel,
}: {
  bounty: RouterOutputs['bounty']['byId'];
  onBooked: (claimId: string) => void;
  onCancel: () => void;
}) {
  const utils = trpc.useUtils();
  const slots = trpc.bounty.slots.useQuery({ bountyId: bounty.id }, { refetchOnMount: 'always' });
  const claim = trpc.bounty.claim.useMutation();
  // The step lives in the address as `?step=1|2|3` (the screen treats any step
  // as "booking open"). A step that needs earlier answers falls back below, so
  // opening `?step=3` cold shows the first step.
  const [stepParam, setStepParam] = useUrlParam('step', ['none', '1', '2', '3'] as const, 'none');
  const rawStep = stepParam === 'none' ? 0 : Number(stepParam) - 1;
  const [tried, setTried] = useState(false);
  const [condition, setCondition] = useState<Condition>();
  const [note, setNote] = useState('');
  const [chosenSpotId, setSpotId] = useState<string>();
  const [startsAt, setStartsAt] = useState<string>();

  const open = slots.data;
  const eligible = CONDITIONS.slice(0, CONDITIONS.indexOf(bounty.minCondition) + 1);
  const spotId = chosenSpotId ?? (open?.spots.length === 1 ? open.spots[0]!.id : undefined);
  const spot = open?.spots.find((s) => s.id === spotId);
  const starts = useMemo(
    () => (open?.slots ?? []).filter((s) => s.spotId === spotId).map((s) => s.startsAt),
    [open, spotId],
  );
  // A time someone else took drops out of the list, and so out of the pick.
  const pickedStart = startsAt && starts.some((d) => d.toISOString() === startsAt) ? startsAt : undefined;
  const price = formatPrice(bounty.priceCents);

  const errors = {
    spot: spot ? undefined : 'Pick a campus meetup place.',
    time: pickedStart ? undefined : 'Pick a time to meet.',
  };
  const left = Object.values(errors).filter(Boolean).length;
  const step = rawStep >= 1 && !condition ? 0 : rawStep >= 2 && left > 0 ? 1 : rawStep;

  const go = (next: number) => {
    setTried(false);
    setStepParam(String(next + 1) as '1' | '2' | '3');
  };

  const book = () => {
    if (!condition || !spotId || !startsAt) return;
    claim.mutate(
      {
        bountyId: bounty.id,
        condition,
        note: note.trim() || undefined,
        spotId,
        startsAt: new Date(startsAt),
        expectedPriceCents: bounty.priceCents,
      },
      {
        onSuccess: (result) => {
          void utils.bounty.invalidate();
          onBooked(result.id);
        },
        onError: (error) => {
          // The time, price or quantity may have changed under us.
          void utils.bounty.byId.invalidate({ id: bounty.id });
          void slots.refetch();
          // Every server refusal about the chosen time says "that time": go
          // back and pick again. Anything else stays here with the reason.
          if (/that time/i.test(error.message)) {
            setStartsAt(undefined);
            go(1);
          }
        },
      },
    );
  };

  let body: React.ReactNode;
  if (step === 0) {
    body = (
      <>
        <View>
          <Text variant="label" color="inkMuted" style={styles.label}>
            What shape is it in?
          </Text>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Condition">
            {eligible.map((c) => (
              <Chip key={c} label={CONDITION_LABELS[c]} selected={condition === c} onPress={() => setCondition(c)} />
            ))}
          </View>
          <Text
            variant="caption"
            color={tried && !condition ? 'danger' : 'inkMuted'}
            style={styles.under}
            accessibilityRole={tried && !condition ? 'alert' : undefined}
          >
            {tried && !condition
              ? 'Pick the condition.'
              : `Dibbs buys this in ${CONDITION_LABELS[bounty.minCondition].toLowerCase()} condition or better.`}
          </Text>
        </View>
        <Input
          label="Anything we should know? (optional)"
          value={note}
          onChangeText={setNote}
          maxLength={300}
          placeholder="e.g. Includes the shelf"
        />
        <View>
          <Text variant="label" color="inkMuted" style={styles.label}>
            What we accept
          </Text>
          <Text variant="body">{bounty.accepts}</Text>
        </View>
        <View style={styles.buttons}>
          <Button title="Continue" size="lg" onPress={() => (condition ? go(1) : setTried(true))} />
          <Button title="Back" variant="ghost" onPress={onCancel} />
        </View>
      </>
    );
  } else if (step === 1) {
    const back = <Button title="Back" variant="ghost" onPress={() => go(0)} />;
    if (slots.isPending) {
      body = (
        <View style={styles.skeletons} accessibilityLabel="Loading meetup times">
          <Skeleton height={76} />
          <Skeleton height={76} />
          <Skeleton height={140} />
        </View>
      );
    } else if (!open) {
      body = (
        <>
          <ErrorState message={slots.error.message} onRetry={() => slots.refetch()} />
          {back}
        </>
      );
    } else if (open.spots.length === 0) {
      body = (
        <>
          <NoHours text={NO_HOURS} />
          {back}
        </>
      );
    } else {
      body = (
        <>
          <ServerErrorNote error={claim.error} />
          <View>
            <Text variant="label" color="inkMuted" style={styles.label}>
              Campus meetup place
            </Text>
            <SpotPicker
              spots={open.spots}
              selectedId={spotId}
              onSelect={(id) => {
                claim.reset();
                setSpotId(id);
              }}
            />
            {tried && errors.spot ? (
              <Text variant="caption" color="danger" style={styles.under} accessibilityRole="alert">
                {errors.spot}
              </Text>
            ) : null}
          </View>
          <Divider />
          <View>
            <Text variant="label" color="inkMuted" style={styles.label}>
              When can you meet?
            </Text>
            {spot ? (
              <SlotChooser
                key={spot.id}
                spotName={spot.name}
                starts={starts}
                timeZone={open.timezone}
                selectedIso={pickedStart}
                onSelect={(iso) => {
                  claim.reset();
                  setStartsAt(iso);
                }}
                onClear={() => setStartsAt(undefined)}
                error={tried ? errors.time : undefined}
              />
            ) : (
              <Text variant="body" color="inkMuted">
                Pick a place to see when Dibbs staff are there.
              </Text>
            )}
          </View>
          {open.slots.length === 0 ? <NoHours text="Every meetup time is taken right now." /> : null}
          <View style={styles.buttons}>
            {tried && left > 0 ? (
              <Text variant="caption" color="danger" style={styles.summary} accessibilityRole="alert">
                {left === 1 ? '1 thing left to fix' : `${left} things left to fix`}
              </Text>
            ) : null}
            <Button title="Continue" size="lg" onPress={() => (left === 0 ? go(2) : setTried(true))} />
            {back}
          </View>
        </>
      );
    }
  } else {
    const zone = open ? zoneAbbreviation(open.timezone) : '';
    body = (
      <>
        <ServerErrorNote error={claim.error} />
        <Card style={styles.card}>
          <Row
            label="Item"
            value={bounty.title}
            sub={[`Condition: ${CONDITION_LABELS[condition!]}`, note.trim()].filter(Boolean).join(' · ')}
          />
          <Divider />
          <Row label="Dibbs pays up to" value={price} />
          <Divider />
          <Row
            label="When"
            value={exactMeetupTime(startsAt!, open!.timezone)}
            sub={zone ? `Campus time (${zone})` : undefined}
          />
          <Row label="Where" value={spot?.name ?? ''} sub={spot?.description} />
        </Card>
        <InspectionNote />
        <Text variant="body" color="inkMuted">
          {`${PRICE_RULE} ${PAYMENT_RULE}`}
        </Text>
        {bounty.isDemo ? (
          <Text variant="caption" color="demo">
            {DEMO_NOTE}
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <Button title="Book this meetup" size="lg" onPress={book} loading={claim.isPending} />
          <Button title="Back" variant="ghost" onPress={() => go(1)} disabled={claim.isPending} />
        </View>
      </>
    );
  }

  return (
    // Keyed by step so each step opens at the top.
    <Screen key={step} scroll contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <View style={styles.progress} accessible accessibilityLabel={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((name, i) => (
            <View key={name} style={[styles.bar, i <= step && styles.barDone]} />
          ))}
        </View>
        <Text variant="caption" color="inkMuted">
          {`Step ${step + 1} of ${STEPS.length}`}
        </Text>
        <Text variant="title" accessibilityRole="header">
          {STEPS[step]}
        </Text>
        <View style={styles.item}>
          <Text variant="bodySm" color="inkMuted">
            {`${bounty.title} · Dibbs pays ${price}`}
          </Text>
          <DemoBadge visible={bounty.isDemo} />
        </View>
      </View>
      {body}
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
  content: { gap: space.xl, paddingTop: space.lg, paddingBottom: space.huge },
  head: { gap: space.xs },
  progress: { flexDirection: 'row', gap: space.xs, marginBottom: space.xs },
  bar: { flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: colors.line },
  barDone: { backgroundColor: colors.accent },
  item: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  label: { marginBottom: space.sm },
  under: { marginTop: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  skeletons: { gap: space.md },
  buttons: { gap: space.md },
  summary: { textAlign: 'center' },
  card: { gap: space.md },
  row: { gap: 2 },
});
