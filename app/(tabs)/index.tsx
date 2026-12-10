/**
 * `/` is kept for old links and the native app's first screen: it forwards to
 * Browse. On web a signed-out visitor goes to the waitlist front door instead.
 * The tabs layout cannot make that call alone: while auth is still loading it
 * renders this screen, and an early forward to /browse would then pass its
 * public-Browse check.
 */
import { Platform } from 'react-native';
import { Redirect } from 'expo-router';

import { useAuth } from '@/hooks/useAuth';

export default function TabsIndexRedirect() {
  const { status } = useAuth();
  if (Platform.OS === 'web') {
    if (status === 'loading') return null;
    if (status === 'signedOut') return <Redirect href="/welcome" />;
  }
  return <Redirect href="/browse" />;
}
