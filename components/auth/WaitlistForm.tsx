/**
 * Email-only waitlist sign-up for the trydibbs.com front door. No account is
 * made and no code is sent: the address is saved for the team (backend
 * routes/waitlist.ts) and shows up on /admin.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/auth/Field';
import { Notice } from '@/components/auth/Notice';
import { describeError } from '@/components/auth/helpers';
import { trpc } from '@/lib/trpc';
import { space } from '@/constants/theme';

// Loose on purpose: the server does the real check. This only catches typos
// like a missing @ or domain before a round trip.
const LOOKS_LIKE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function WaitlistForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const [joined, setJoined] = useState<string>();
  const join = trpc.waitlist.join.useMutation();

  const submit = () => {
    const value = email.trim().toLowerCase();
    if (!LOOKS_LIKE_EMAIL.test(value)) {
      setError('Enter a full email address, like you@arizona.edu.');
      return;
    }
    join.mutate(
      { email: value },
      {
        onSuccess: () => setJoined(value),
        onError: (e) => {
          const { network } = describeError(e, '');
          setError(network ? 'Can’t reach Dibbs right now. Check your connection and try again.' : 'That didn’t go through. Try again in a minute.');
        },
      },
    );
  };

  if (joined) {
    return (
      <View style={styles.wrap}>
        <Notice tone="success">You’re on the list. We’ll email {joined} when Dibbs opens.</Notice>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Field
        label="Email"
        placeholder="you@arizona.edu"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setError(undefined);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        autoComplete="email"
        error={error}
        onSubmitEditing={submit}
        returnKeyType="send"
        editable={!join.isPending}
      />
      <Button title="Join the waitlist" onPress={submit} loading={join.isPending} />
      <Text variant="small" color="inkMuted">
        Just your email. No account, no password, and we won’t share it.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
});
