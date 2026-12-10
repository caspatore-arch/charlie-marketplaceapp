/**
 * Browse is a tab whose own Stack holds /browse and /browse/<category>, so
 * each has its own address. No header (the Browse screen draws its own) and no
 * animation: switching category replaces one screen with the same screen, and
 * a slide would read as a flicker.
 */
import { Stack } from 'expo-router';

export default function BrowseLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'none' }} />;
}
