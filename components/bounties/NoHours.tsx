/**
 * Shown when there's no time to book: says so, promises nothing, and offers the
 * other way to sell to Dibbs.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { colors, space } from '@/constants/theme';

export function NoHours({ text }: { text: string }) {
  const router = useRouter();
  return (
    <Card style={styles.card}>
      <Text variant="body">{text}</Text>
      <Text variant="bodySm" color="inkMuted">
        You can also send the item to our team through Call Dibbs.
      </Text>
      <Button title="Call Dibbs instead" variant="secondary" onPress={() => router.dismissTo('/call-dibbs')} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md, backgroundColor: colors.tint },
});
