/**
 * Staff: when and where you'll be. Students can only book the 15-minute times
 * inside these hours.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { SpotPicker } from '@/components/SpotPicker';
import { ProposalTimePicker } from '@/components/reservation/ProposalTimePicker';
import { ServerErrorNote } from '@/components/offers/ServerErrorNote';
import { clockTime, proposalSlotStarts, relativeDayLabel, shortDate } from '@/components/booking/time';
import { space } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/types';

type Shift = RouterOutputs['bountyStaff']['shifts']['list'][number];

const LENGTHS = [1, 2, 3, 4];
const HOUR_MS = 60 * 60_000;

function hoursLabel(startsAt: Date, endsAt: Date, timeZone?: string): string {
  const day = relativeDayLabel(startsAt, timeZone);
  const date = shortDate(startsAt, timeZone);
  const dayPart = day === 'Today' || day === 'Tomorrow' ? `${day}, ${date}` : date;
  return `${dayPart} · ${clockTime(startsAt, timeZone)} to ${clockTime(endsAt, timeZone)}`;
}

export function HoursSection() {
  const query = trpc.bountyStaff.shifts.list.useQuery();
  const [adding, setAdding] = useState(false);

  if (query.isPending) return <Skeleton height={140} />;
  if (!query.data) return <ErrorState message={query.error.message} onRetry={() => query.refetch()} />;

  return (
    <View style={styles.wrap}>
      {adding ? <AddHours onDone={() => setAdding(false)} /> : <Button title="Add hours" onPress={() => setAdding(true)} />}
      {query.data.length === 0 ? (
        <EmptyState title="No hours posted" body="Until you add some, nobody can book a bounty." />
      ) : (
        query.data.map((shift) => <ShiftCard key={shift.id} shift={shift} />)
      )}
    </View>
  );
}

function ShiftCard({ shift }: { shift: Shift }) {
  const utils = trpc.useUtils();
  const remove = trpc.bountyStaff.shifts.remove.useMutation({
    onSettled: () => {
      void utils.bountyStaff.shifts.invalidate();
      void utils.bounty.slots.invalidate();
    },
  });
  const when = hoursLabel(shift.startsAt, shift.endsAt, shift.timezone);
  return (
    <Card style={styles.card}>
      <Text variant="heading">{when}</Text>
      <Text variant="bodySm" color="inkMuted">
        {`${shift.spotName} · ${shift.staffName} · ${shift.bookedCount} booked`}
      </Text>
      <ServerErrorNote error={remove.error} />
      <Button
        title="Remove"
        variant="ghost"
        onPress={() => remove.mutate({ id: shift.id })}
        loading={remove.isPending}
        accessibilityLabel={`Remove hours ${when}`}
      />
    </Card>
  );
}

function AddHours({ onDone }: { onDone: () => void }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const campuses = trpc.campus.list.useQuery();
  const spots = trpc.campus.spots.useQuery({ campusId: user?.campusId ?? '' }, { enabled: !!user?.campusId });
  const timeZone = campuses.data?.find((c) => c.id === user?.campusId)?.timezone;

  const [spotId, setSpotId] = useState<string | undefined>();
  const [startsAt, setStartsAt] = useState<string | undefined>();
  const [length, setLength] = useState(2);
  const [openedAt] = useState(() => new Date());
  // Half-hour starts are plenty for a shift, and keep the list short.
  const starts = useMemo(
    () => proposalSlotStarts(timeZone, openedAt, { leadMinutes: 0 }).filter((d) => d.getTime() % (30 * 60_000) === 0),
    [timeZone, openedAt],
  );

  const create = trpc.bountyStaff.shifts.create.useMutation({
    onSuccess: () => {
      void utils.bountyStaff.shifts.invalidate();
      void utils.bounty.slots.invalidate();
      onDone();
    },
  });

  const start = startsAt ? new Date(startsAt) : null;
  const end = start ? new Date(start.getTime() + length * HOUR_MS) : null;
  const spot = spots.data?.find((s) => s.id === spotId);

  return (
    <Card style={styles.form}>
      <Text variant="heading" accessibilityRole="header">
        Where will you be?
      </Text>
      {spots.data ? (
        <SpotPicker spots={spots.data} selectedId={spotId} onSelect={setSpotId} />
      ) : spots.isError ? (
        <ErrorState message={spots.error.message} onRetry={() => spots.refetch()} />
      ) : (
        <Skeleton height={120} />
      )}
      <Text variant="heading" accessibilityRole="header">
        Starting when?
      </Text>
      <ProposalTimePicker starts={starts} timeZone={timeZone} selectedIso={startsAt} onSelect={setStartsAt} showPick={false} />
      <Text variant="heading" accessibilityRole="header">
        For how long?
      </Text>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Length">
        {LENGTHS.map((h) => (
          <Chip key={h} label={`${h} hr`} selected={length === h} onPress={() => setLength(h)} />
        ))}
      </View>
      {start && end && spot ? (
        <Text variant="label">{`${hoursLabel(start, end, timeZone)} at ${spot.name}`}</Text>
      ) : null}
      <ServerErrorNote error={create.error} />
      <Button
        title="Post these hours"
        onPress={() => start && end && spot && create.mutate({ spotId: spot.id, startsAt: start, endsAt: end })}
        disabled={!start || !spot}
        loading={create.isPending}
      />
      <Button title="Cancel" variant="ghost" onPress={onDone} />
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  card: { gap: space.xs },
  form: { gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
