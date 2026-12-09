/**
 * Support page. Public (no sign-in), so it can be the Support URL on the App
 * Store listing: https://trydibbs.com/support. Apple checks that this page
 * loads and tells a user how to get help.
 *
 * Copy follows the project's honesty rules: Dibbs does not hold money, does
 * not verify identity and cannot guarantee how a trade turns out. Layout
 * mirrors app/legal/privacy.tsx.
 */
import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextLink } from '@/components/ui/TextLink';
import { Button } from '@/components/ui/Button';
import { colors, radius, space } from '@/constants/theme';
import { OPERATOR_CONTACT_EMAIL } from '@/constants/legal';

const SECTIONS: { heading: string; body: string[] }[] = [
  {
    heading: 'Report a listing, post or person',
    body: [
      'Open the person’s profile or your conversation with them and choose Report. On a Community post, open the post’s menu and choose Report post. For a booked meetup, open it and choose Report a problem.',
      'Reports go to the Dibbs team. We can remove a listing or post and restrict an account. We cannot recover an item or money.',
    ],
  },
  {
    heading: 'Block someone',
    body: [
      'Open their profile or your conversation and choose Block. Their listings stop showing in your feed, and they can no longer message you or request your items. You can unblock them from Settings.',
    ],
  },
  {
    heading: 'Close your account',
    body: [
      'Go to Profile, then Settings, then Close account. Your name, email, photo and bio are removed straight away. The Privacy Policy lists what is deleted later and what is kept.',
      `If you cannot sign in, email ${OPERATOR_CONTACT_EMAIL} from the address on the account and we will close it for you.`,
    ],
  },
  {
    heading: 'Meetups and payment',
    body: [
      'Dibbs does not take or hold payment. You pay the other person directly when you meet, and Dibbs cannot refund or reverse it.',
      'A campus email shows someone can receive mail at that school. Dibbs does not check anyone’s identity. Meet in a public place, and in an emergency call 911 or campus police.',
    ],
  },
];

export default function SupportScreen() {
  return (
    <Screen scroll contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: 'Support' }} />

      <Text variant="title" style={styles.title}>
        Dibbs support
      </Text>

      <View style={styles.summary}>
        <Text variant="heading" style={styles.heading}>
          Contact us
        </Text>
        <Text variant="body" style={styles.paragraph} selectable>
          Email {OPERATOR_CONTACT_EMAIL}. Include the email on your account and, if it is about a listing or a
          meetup, its title.
        </Text>
        <Button
          title="Email support"
          onPress={() => {
            void Linking.openURL(`mailto:${OPERATOR_CONTACT_EMAIL}`);
          }}
          accessibilityLabel={`Email ${OPERATOR_CONTACT_EMAIL}`}
        />
      </View>

      {SECTIONS.map((section) => (
        <View key={section.heading} style={styles.section}>
          <Text variant="heading" style={styles.heading}>
            {section.heading}
          </Text>
          {section.body.map((paragraph, i) => (
            <Text key={i} variant="body" color="inkMuted" style={styles.paragraph} selectable>
              {paragraph}
            </Text>
          ))}
        </View>
      ))}

      <View style={styles.footer}>
        <Text variant="label" color="inkMuted">
          See also
        </Text>
        <TextLink href="/legal/terms">Terms of Service</TextLink>
        <TextLink href="/legal/privacy">Privacy Policy</TextLink>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.huge },
  summary: {
    backgroundColor: colors.tint,
    borderRadius: radius.xl,
    padding: space.lg,
    marginTop: space.lg,
    gap: space.sm,
  },
  footer: { marginTop: space.xxxl, gap: space.sm },
  title: { marginTop: space.xl, marginBottom: space.sm },
  section: { marginTop: space.xl },
  heading: { marginBottom: space.sm },
  paragraph: { lineHeight: 22, marginBottom: space.sm },
});
