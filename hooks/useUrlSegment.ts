/**
 * One piece of screen state kept in a path segment (`/inbox/[tab]`).
 *
 * `const [tab, setTab] = useUrlSegment('tab', ['meetups', 'offers', 'messages'] as const, 'meetups')`
 *
 * Reads the segment from the route (an unknown value gives `fallback`, so
 * `/inbox/foo` shows the default tab) and writes it with `setParams` on this
 * screen's own route, which replaces the history entry instead of adding one.
 */
import { useCallback } from 'react';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { oneOf } from '@/lib/urls';

export function useUrlSegment<T extends string>(
  name: string,
  allowed: readonly T[],
  fallback: T,
): [T, (next: T) => void] {
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const navigation = useNavigation();
  const value = oneOf(params[name], allowed, fallback);

  const set = useCallback(
    (next: T) => {
      (navigation as unknown as { setParams: (p: Record<string, unknown>) => void }).setParams({ [name]: next });
    },
    [navigation, name],
  );

  return [value, set];
}
