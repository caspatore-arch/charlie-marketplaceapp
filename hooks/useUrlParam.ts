/**
 * One piece of screen state kept in the address bar (a query param).
 *
 * `const [mode, setMode] = useUrlParam('mode', ['choose', 'list', 'both'] as const, 'choose')`
 *
 * Reads the param from the route (invalid or missing values give `fallback`)
 * and writes it with `setParams` on this screen's own route, which replaces
 * the current history entry instead of adding one. Writing the fallback value
 * removes the param, so default state keeps a clean address.
 */
import { useCallback } from 'react';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { oneOf } from '@/lib/urls';

export function useUrlParam<T extends string>(
  name: string,
  allowed: readonly T[],
  fallback: T,
): [T, (next: T) => void] {
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const navigation = useNavigation();
  const value = oneOf(params[name], allowed, fallback);

  const set = useCallback(
    (next: T) => {
      // undefined drops the key from the address; bound to this screen's route
      // so a late write (debounce, async callback) never lands on another screen.
      (navigation as unknown as { setParams: (p: Record<string, unknown>) => void }).setParams({
        [name]: next === fallback ? undefined : next,
      });
    },
    [navigation, name, fallback],
  );

  return [value, set];
}
