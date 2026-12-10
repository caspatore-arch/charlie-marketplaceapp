/**
 * Auth context hook. The actual state lives in <AuthProvider> (components/AuthProvider.tsx);
 * this file only defines the context shape + the two hooks screens use.
 */
import { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import type { AuthUser, PhoneVerifyResult } from '@/types';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

export interface EmailCodeResult {
  ok: boolean;
  simulated: boolean;
  resendAfterSeconds: number;
}

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  /** Step 1 of email sign-in: emails a 6-digit code (printed to the server log when `simulated`). */
  requestCode: (email: string) => Promise<EmailCodeResult>;
  /** Step 2: verify the code (and optionally set a display name on first sign-in). */
  signInWithCode: (
    email: string,
    code: string,
    displayName?: string,
  ) => Promise<{ isNewAccount: boolean }>;
  /** Phone step 1: text a 6-digit code (printed to the server log when simulated). */
  requestPhoneCode: (phone: string) => Promise<{
    simulated: boolean;
    resendAfterSeconds: number;
    expiresInSeconds: number;
  }>;
  /**
   * Phone step 2. Resolves `{ status: 'needs_profile' }` for a new number (call again with the
   * same code plus displayName + campusId), or signs in and resolves `{ status: 'signed_in' }`.
   */
  verifyPhoneCode: (input: {
    phone: string;
    code: string;
    displayName?: string;
    campusId?: string;
    smsOptIn?: boolean;
  }) => Promise<PhoneVerifyResult>;
  /** Store a session token returned by the server (e.g. `auth.confirmEmailLink` with switchedAccount). */
  applyToken: (token: string) => Promise<void>;
  /** Dev-only shortcut, enabled when EXPO_PUBLIC_DEV_LOGIN === '1'. */
  devSignIn: (userId: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

/** Read auth state + actions. Must be used within <AuthProvider>. */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}

/**
 * Returns a guard function screens call before a gated action (message seller,
 * request meetup, save, sell, etc). If signed out, it routes to sign-in with
 * `returnTo` set to the current path and returns false; otherwise returns true.
 * On the web the only signed-out door is the waitlist, so there it routes to
 * /welcome (which carries `returnTo` through its log-in) and no account can be
 * created past the waitlist. Native is unchanged.
 *
 * On the web, a caller that passes `'/'` (e.g. Like or Save on a Browse card)
 * means "bring me back to where I was": the return address becomes the current
 * address, path and query (`/browse/tech?q=desk`), not the home page. Any
 * other `returnTo` is used as given.
 *
 * Usage: `const requireAuth = useRequireAuth(); if (!requireAuth('/listing/123')) return;`
 */
export function useRequireAuth() {
  const { status } = useAuth();
  const router = useRouter();

  return function requireAuth(returnTo: string): boolean {
    if (status === 'signedIn') return true;
    if (Platform.OS === 'web') {
      let target = returnTo;
      if (returnTo === '/' && typeof window !== 'undefined') {
        const here = `${window.location.pathname}${window.location.search}`;
        if (window.location.pathname !== '/' && window.location.pathname !== '/welcome') target = here;
      }
      router.push({ pathname: '/welcome', params: { returnTo: target } });
    } else {
      router.push({ pathname: '/auth/sign-in', params: { returnTo } });
    }
    return false;
  };
}
