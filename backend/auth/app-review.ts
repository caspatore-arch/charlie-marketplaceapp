/**
 * App Review sign-in: one account that signs in with a fixed code instead of
 * an emailed one, so Apple's reviewer can get into the app. Apple cannot read
 * a code sent to an inbox it does not own.
 *
 * OFF unless both APP_REVIEW_EMAIL and APP_REVIEW_CODE are set on the server
 * (backend/env.ts `appReview`). Turn it off again once review is done.
 *
 * A fixed 6-digit code is a weak standing password, so this file adds what
 * emailed codes get from expiry:
 *  - at most REVIEW_MAX_FAILURES wrong codes per REVIEW_LOCK_WINDOW_MS, then
 *    every attempt is refused until the window passes (a right code included);
 *  - the account can never be staff or a moderator (`reviewAccountMayNotBe`).
 *
 * This account's email was never proven by a code. Nothing may treat it as a
 * verified inbox: it does not get campus verification, and it is refused if
 * the address is listed in DIBBS_STAFF_EMAILS.
 *
 * Failures are counted in memory, which is correct for the single API
 * instance Dibbs runs. With several instances the limit is per instance.
 */
import crypto from 'node:crypto';

export const REVIEW_MAX_FAILURES = 5;
export const REVIEW_LOCK_WINDOW_MS = 60 * 60 * 1000;

let failureTimes: number[] = [];

function recentFailures(now: number): number[] {
  failureTimes = failureTimes.filter((t) => now - t < REVIEW_LOCK_WINDOW_MS);
  return failureTimes;
}

export type ReviewCodeResult = 'ok' | 'wrong' | 'locked';

/** Compares in constant time and counts wrong guesses toward the lock. */
export function checkReviewCode(given: string, expected: string, now: number = Date.now()): ReviewCodeResult {
  if (recentFailures(now).length >= REVIEW_MAX_FAILURES) return 'locked';
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  if (crypto.timingSafeEqual(a, b)) return 'ok';
  failureTimes.push(now);
  return 'wrong';
}

/** Why an account must not be used as the review account, or null if it may. */
export function reviewAccountMayNotBe(
  account: { id: string | null; email: string },
  lists: { moderatorUserIds: string[]; staffUserIds: string[]; staffEmails: string[] },
): string | null {
  if (lists.staffEmails.includes(account.email)) return 'the review email is listed in DIBBS_STAFF_EMAILS';
  if (account.id && lists.staffUserIds.includes(account.id)) return 'the review account is listed in DIBBS_STAFF_USER_IDS';
  if (account.id && lists.moderatorUserIds.includes(account.id)) return 'the review account is listed in MODERATOR_USER_IDS';
  return null;
}

export function resetReviewLockForTests(): void {
  failureTimes = [];
}
