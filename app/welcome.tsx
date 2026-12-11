/**
 * The old front door of trydibbs.com. The waitlist was removed (owner,
 * 2026-12-10): visitors go straight into the app, and sign-in creates an
 * account for a new email. Old links to /welcome (with `returnTo`) forward to
 * sign-in, or straight to where they were headed when already signed in.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

import { safeReturnTo } from '@/components/auth/helpers';
import { useAuth } from '@/hooks/useAuth';

export default function WelcomeRedirect() {
  const { status } = useAuth();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const next = safeReturnTo(Array.isArray(returnTo) ? returnTo[0] : returnTo);
  if (status === 'loading') return null;
  if (status === 'signedIn') return <Redirect href={next as never} />;
  return <Redirect href={{ pathname: '/auth/sign-in', params: { returnTo: next } } as never} />;
}
