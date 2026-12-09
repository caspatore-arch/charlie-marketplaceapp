/**
 * Staff: the bounties themselves. Add one, edit it (a new price only applies to
 * new claims), pause it, or retire it.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Badge } from '@/components/ui/Badge';
import { Input, TextArea } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { DemoBadge } from '@/components/DemoBadge';
import { ServerErrorNote } from '@/components/offers/ServerErrorNote';
import { parseDollarsToCents } from '@/components/booking/time';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITIONS,
  CONDITION_LABELS,
  type Category,
  type Condition,
} from '@/constants/campus';
import { space } from '@/constants/theme';
import { trpc } from '@/lib/trpc';
import type { RouterOutputs } from '@/types';
import { formatPrice } from '@/utils/format';

type Row = RouterOutputs['bountyStaff']['bounties']['list'][number];

const STATUS_LABEL = { active: 'Live', paused: 'Paused', retired: 'Retired' } as const;

export function BountiesSection() {
  const query = trpc.bountyStaff.bounties.list.useQuery();
  /** 'new', a bounty id being edited, or null. */
  const [editing, setEditing] = useState<string | null>(null);

  if (query.isPending) return <Skeleton height={140} />;
  if (!query.data) return <ErrorState message={query.error.message} onRetry={() => query.refetch()} />;

  return (
    <View style={styles.wrap}>
      {editing === 'new' ? (
        <BountyForm onDone={() => setEditing(null)} />
      ) : (
        <Button title="New bounty" onPress={() => setEditing('new')} />
      )}
      {query.data.length === 0 ? (
        <EmptyState title="No bounties yet" body="Add one here, or load the catalog with npm run bounties:import." />
      ) : (
        query.data.map((row) =>
          editing === row.id ? (
            <BountyForm key={row.id} bounty={row} onDone={() => setEditing(null)} />
          ) : (
            <BountyCard key={row.id} row={row} onEdit={() => setEditing(row.id)} />
          ),
        )
      )}
    </View>
  );
}

function useRefreshBounties() {
  const utils = trpc.useUtils();
  return () => {
    void utils.bountyStaff.bounties.invalidate();
    void utils.bounty.invalidate();
  };
}

function BountyCard({ row, onEdit }: { row: Row; onEdit: () => void }) {
  const refresh = useRefreshBounties();
  const setStatus = trpc.bountyStaff.bounties.setStatus.useMutation({ onSuccess: refresh });
  const to = (status: Row['status']) => setStatus.mutate({ id: row.id, status });
  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Text variant="heading" style={styles.title}>
          {row.title}
        </Text>
        <Text variant="heading" color="accent">
          {formatPrice(row.priceCents)}
        </Text>
      </View>
      <View style={styles.chips}>
        <Badge kind="status" label={STATUS_LABEL[row.status]} tone={row.status === 'active' ? 'success' : 'neutral'} />
        <DemoBadge visible={row.isDemo} />
      </View>
      <Text variant="caption" color="inkMuted">
        {`${CATEGORY_LABELS[row.category]} · ${CONDITION_LABELS[row.minCondition]} or better · ${row.taken} booked or bought${row.quantityWanted ? ` of ${row.quantityWanted}` : ''}`}
      </Text>
      <ServerErrorNote error={setStatus.error} />
      <View style={styles.chips}>
        <Button title="Edit" variant="secondary" onPress={onEdit} />
        {row.status === 'active' ? (
          <Button title="Pause" variant="secondary" onPress={() => to('paused')} loading={setStatus.isPending} />
        ) : (
          <Button title="Make live" variant="secondary" onPress={() => to('active')} loading={setStatus.isPending} />
        )}
        {row.status !== 'retired' ? (
          <Button title="Retire" variant="ghost" onPress={() => to('retired')} disabled={setStatus.isPending} />
        ) : null}
      </View>
    </Card>
  );
}

function BountyForm({ bounty, onDone }: { bounty?: Row; onDone: () => void }) {
  const refresh = useRefreshBounties();
  const done = () => {
    refresh();
    onDone();
  };
  const create = trpc.bountyStaff.bounties.create.useMutation({ onSuccess: done });
  const update = trpc.bountyStaff.bounties.update.useMutation({ onSuccess: done });

  const [title, setTitle] = useState(bounty?.title ?? '');
  const [category, setCategory] = useState<Category>(bounty?.category ?? 'dorm');
  const [description, setDescription] = useState(bounty?.description ?? '');
  const [accepts, setAccepts] = useState(bounty?.accepts ?? '');
  const [minCondition, setMinCondition] = useState<Condition>(bounty?.minCondition ?? 'good');
  const [price, setPrice] = useState(bounty ? String(bounty.priceCents / 100) : '');
  const [quantity, setQuantity] = useState(bounty?.quantityWanted ? String(bounty.quantityWanted) : '');

  const priceCents = parseDollarsToCents(price);
  const quantityWanted = quantity.trim() ? Number(quantity.trim()) : null;
  const quantityOk = quantityWanted === null || (Number.isInteger(quantityWanted) && quantityWanted > 0);
  const ready =
    title.trim().length >= 2 && !!description.trim() && !!accepts.trim() && !!priceCents && priceCents > 0 && quantityOk;

  const save = () => {
    if (!ready) return;
    const fields = { title, category, description, accepts, minCondition, priceCents: priceCents!, quantityWanted };
    if (bounty) update.mutate({ id: bounty.id, ...fields });
    else create.mutate(fields);
  };

  return (
    <Card style={styles.form}>
      <Text variant="heading" accessibilityRole="header">
        {bounty ? 'Edit bounty' : 'New bounty'}
      </Text>
      <Input label="Item" value={title} onChangeText={setTitle} maxLength={80} placeholder="e.g. Mini fridge" />
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Category">
        {CATEGORIES.map((c) => (
          <Chip key={c} label={CATEGORY_LABELS[c]} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </View>
      <TextArea label="Description" value={description} onChangeText={setDescription} maxLength={600} />
      <TextArea label="What we accept" value={accepts} onChangeText={setAccepts} maxLength={600} />
      <Text variant="label">Worst condition we take</Text>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Minimum condition">
        {CONDITIONS.map((c) => (
          <Chip key={c} label={CONDITION_LABELS[c]} selected={minCondition === c} onPress={() => setMinCondition(c)} />
        ))}
      </View>
      <Input label="Price Dibbs pays ($)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="40" />
      <Input
        label="How many we want (optional)"
        value={quantity}
        onChangeText={setQuantity}
        keyboardType="number-pad"
        placeholder="No limit"
        error={quantityOk ? undefined : 'Use a whole number.'}
      />
      {bounty ? (
        <Text variant="caption" color="inkMuted">
          A new price applies to new claims. Booked meetups keep the price they were booked at.
        </Text>
      ) : null}
      <ServerErrorNote error={create.error ?? update.error} />
      <Button title="Save" onPress={save} disabled={!ready} loading={create.isPending || update.isPending} />
      <Button title="Cancel" variant="ghost" onPress={onDone} />
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  card: { gap: space.sm },
  form: { gap: space.md },
  top: { flexDirection: 'row', gap: space.md },
  title: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
