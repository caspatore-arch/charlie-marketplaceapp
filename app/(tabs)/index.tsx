/**
 * `/` is kept for old links and the app's first screen: it forwards to Browse,
 * signed in or not (the website's waitlist front door was removed by the
 * owner, 2026-12-10).
 */
import { Redirect } from 'expo-router';

export default function TabsIndexRedirect() {
  return <Redirect href="/browse" />;
}
