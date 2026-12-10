/**
 * Community is a tab whose own Stack holds its index redirect and its tab route, so
 * each tab has its own address. No header (the screens draw their own) and no
 * animation: switching tabs replaces one screen with the same screen.
 */
import { Stack } from 'expo-router';

export default function CommunityLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'none' }} />;
}
