/**
 * "When can you meet?" for a bounty, laid out like the Sell flow's
 * WindowEditor: the chosen time as a removable row, then day chips and time
 * chips. The difference is on purpose. A seller listing an item offers their own
 * hours; here the only choices are the open 15-minute times Dibbs staff are
 * working, as the server sends them, and exactly one is picked.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { Chip } from '@/components/ui/Chip';
import { SLOT_MS, clockTime, dayKey, relativeDayLabel, shortDate, zoneAbbreviation } from '@/components/booking/time';
import { colors, radius, space } from '@/constants/theme';

export function SlotChooser({
  spotName,
  starts,
  timeZone,
  selectedIso,
  onSelect,
  onClear,
  error,
}: {
  spotName: string;
  /** Open start times at the chosen spot, soonest first. */
  starts: Date[];
  timeZone: string;
  selectedIso?: string;
  onSelect: (iso: string) => void;
  onClear: () => void;
  error?: string;
}) {
  const [chosenDay, setDay] = useState<string>();

  if (starts.length === 0) {
    return (
      <Text variant="body" color="inkMuted">
        {`No times left at ${spotName}. Try another place.`}
      </Text>
    );
  }

  const days = new Map<string, Date>();
  for (const t of starts) {
    const key = dayKey(t, timeZone);
    if (!days.has(key)) days.set(key, t);
  }
  // The picked time's day, else the day tapped, else the first with room.
  const wanted = chosenDay ?? (selectedIso ? dayKey(new Date(selectedIso), timeZone) : undefined);
  const day = wanted && days.has(wanted) ? wanted : [...days.keys()][0]!;
  const zone = zoneAbbreviation(timeZone);
  const label = (t: Date) => `${relativeDayLabel(t, timeZone)}, ${clockTime(t, timeZone)}`;
  const selected = selectedIso ? new Date(selectedIso) : undefined;

  return (
    <View>
      <Text variant="body" color="inkMuted" style={styles.hint}>
        {`Dibbs staff are at ${spotName} at these times. Each meetup is 15 minutes.`}
      </Text>

      {selected ? (
        <View style={styles.row}>
          <Text variant="body" style={styles.rowText}>
            {`${label(selected)} – ${clockTime(new Date(selected.getTime() + SLOT_MS), timeZone)}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove time ${label(selected)}`}
            onPress={onClear}
            hitSlop={14}
            style={styles.deleteButton}
          >
            <Trash2 size={18} color={colors.danger} />
          </Pressable>
        </View>
      ) : (
        <Text
          variant="body"
          color={error ? 'danger' : 'inkMuted'}
          style={styles.hint}
          accessibilityRole={error ? 'alert' : undefined}
        >
          {error ?? 'Pick one time.'}
        </Text>
      )}

      <Text variant="label" color="inkMuted" style={styles.sectionLabel}>
        Day
      </Text>
      <View style={styles.chipWrap}>
        {[...days].map(([key, first]) => {
          const relative = relativeDayLabel(first, timeZone);
          const date = shortDate(first, timeZone);
          return (
            <Chip
              key={key}
              // Past tomorrow the relative name is just the weekday, which the date already says.
              label={date.startsWith(relative) ? date : `${relative} · ${date}`}
              selected={day === key}
              onPress={() => setDay(key)}
            />
          );
        })}
      </View>

      <Text variant="heading" style={styles.heading}>
        Pick a time
      </Text>
      <Text variant="caption" color="inkMuted" style={styles.hint}>
        {`Times shown in campus time${zone ? ` (${zone})` : ''}.`}
      </Text>
      <View style={styles.chipWrap}>
        {starts
          .filter((t) => dayKey(t, timeZone) === day)
          .map((t) => {
            const iso = t.toISOString();
            return (
              <Chip
                key={iso}
                label={clockTime(t, timeZone)}
                accessibilityLabel={label(t)}
                selected={selectedIso === iso}
                onPress={() => (selectedIso === iso ? onClear() : onSelect(iso))}
              />
            );
          })}
      </View>
    </View>
  );
}

// Same measurements as components/sell/WindowEditor.tsx.
const styles = StyleSheet.create({
  hint: { marginBottom: space.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.md,
    marginBottom: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    minHeight: 48,
  },
  rowText: { flex: 1 },
  deleteButton: { padding: space.sm },
  sectionLabel: { marginBottom: space.sm },
  heading: { marginTop: space.lg },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
