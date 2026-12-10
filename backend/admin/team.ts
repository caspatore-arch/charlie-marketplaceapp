/**
 * Team sign-in for /admin: people listed in DIBBS_TEAM_EMAILS get a 6-digit
 * code by email and then a read-only, analytics-only view. The owner keeps
 * the password and the full dashboard (backend/admin/routes.ts).
 *
 * Codes live in the existing `email_codes` table, kept apart from the app's
 * own sign-in codes so neither can be redeemed by the other:
 *  - `email` is `admin-team:<address>`, never a plain address, so the app's
 *    lookups (`auth.verifyCode`, `auth.confirmEmailLink`) and its per-email
 *    hourly cap in `sendEmailCode` never see these rows;
 *  - `code` is `team:` + HMAC(team code key, email + code), never the 6
 *    digits, so it can't equal the app's 6-character input either.
 *
 * The session cookie carries the email and an expiry, HMAC-signed with the
 * team session key. It is re-checked on every request, including that the
 * email is still listed, so removing an email locks that person out at once.
 *
 * Both keys come from ADMIN_TEAM_SECRET (two labels), NEVER from
 * ADMIN_PASSWORD: a team member holds a signed cookie, and a key derived from
 * the password would let them test password guesses offline. Unset secret =
 * one random key per process (team sessions and pending codes end on
 * restart). Rotating ADMIN_TEAM_SECRET signs out every team member and voids
 * pending codes; changing ADMIN_PASSWORD does not affect the team.
 */
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, gte, isNull, like } from 'drizzle-orm';

import { db } from '../db/client';
import { emailCodes } from '../db/schema';
import { emailProvider, teamCodeEmail } from '../email/provider';
import { env } from '../env';
import type { AdminStats } from './stats';
import { VISIT_SOURCES } from './visits';

export const TEAM_COOKIE = 'dibbs_team';
export const TEAM_CODE_TTL_MS = 10 * 60 * 1000;
export const TEAM_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REQUEST_COOLDOWN_MS = 60 * 1000;
const MAX_REQUESTS_PER_HOUR = 5;
export const MAX_VERIFY_FAILURES = 5;
const VERIFY_WINDOW_MS = 15 * 60 * 1000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROW_PREFIX = 'admin-team:';
const CODE_PREFIX = 'team:';

export function normaliseEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

/** Team sign-in exists only while the list is non-empty (and /admin is on). */
export function teamEnabled(): boolean {
  return env.dibbsTeamEmails.length > 0;
}

function isTeamEmail(email: string): boolean {
  return env.dibbsTeamEmails.includes(email);
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Stable for the life of the process; used only while ADMIN_TEAM_SECRET is unset. */
const fallbackSecret = randomBytes(32);

/** Read on every call so a changed ADMIN_TEAM_SECRET takes effect (and tests can switch it). */
function teamKey(label: 'dibbs-team-code-key-v1' | 'dibbs-team-session-key-v1'): Buffer {
  return createHmac('sha256', env.adminTeamSecret ?? fallbackSecret).update(label).digest();
}

const rowEmail = (email: string) => `${ROW_PREFIX}${email}`;

function codeHash(email: string, code: string): string {
  const mac = createHmac('sha256', teamKey('dibbs-team-code-key-v1'))
    .update(`${email}\n${code}`)
    .digest('base64url');
  return `${CODE_PREFIX}${mac}`;
}

/* ------------------------------------------------------------ codes */

const inflight = new Set<Promise<void>>();

/**
 * Issues and emails a code when `rawEmail` is listed and under its limits
 * (one a minute, five an hour). Callers answer the same way whatever happens
 * here: the same lookup runs for listed and unlisted addresses, and the email
 * is sent in the background so response time doesn't reveal the list.
 */
export async function requestTeamCode(rawEmail: unknown): Promise<void> {
  const email = normaliseEmail(rawEmail);
  if (!email) return;
  const now = Date.now();
  const recent = await db
    .select({ expiresAt: emailCodes.expiresAt })
    .from(emailCodes)
    .where(
      and(
        eq(emailCodes.email, rowEmail(email)),
        like(emailCodes.code, `${CODE_PREFIX}%`),
        gte(emailCodes.expiresAt, new Date(now - 60 * 60 * 1000 + TEAM_CODE_TTL_MS)),
      ),
    );
  if (!isTeamEmail(email)) return;
  const issued = recent.map((r) => r.expiresAt.getTime() - TEAM_CODE_TTL_MS);
  if (issued.some((t) => now - t < REQUEST_COOLDOWN_MS)) return;
  if (issued.length >= MAX_REQUESTS_PER_HOUR) return;
  if (issuing.has(email)) return; // two requests at once: one code
  issuing.add(email);

  // Writing the code and sending it happen after the response, so a listed
  // address costs the caller the same single lookup as an unlisted one.
  const job = issueAndSend(email, now)
    .catch((err) => console.error('[admin] team code send failed:', err instanceof Error ? err.message : err))
    .finally(() => {
      issuing.delete(email);
      inflight.delete(job);
    });
  inflight.add(job);
}

const issuing = new Set<string>();

async function issueAndSend(email: string, now: number): Promise<void> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  // A new code replaces any earlier unused one.
  await db
    .update(emailCodes)
    .set({ consumedAt: new Date(now) })
    .where(and(eq(emailCodes.email, rowEmail(email)), like(emailCodes.code, `${CODE_PREFIX}%`), isNull(emailCodes.consumedAt)));
  const [row] = await db
    .insert(emailCodes)
    .values({ email: rowEmail(email), code: codeHash(email, code), expiresAt: new Date(now + TEAM_CODE_TTL_MS) })
    .returning({ id: emailCodes.id });
  try {
    await emailProvider().send(teamCodeEmail(email, code));
  } catch (err) {
    await db.update(emailCodes).set({ consumedAt: new Date() }).where(eq(emailCodes.id, row!.id)).catch(() => {});
    throw err;
  }
}

/** Per-email verify failures (in memory, single instance like backend/ratelimit.ts). */
const failures = new Map<string, { count: number; resetAt: number }>();

function failureBucket(email: string, now: number) {
  if (failures.size > 5000) for (const [k, b] of failures) if (b.resetAt <= now) failures.delete(k);
  let b = failures.get(email);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + VERIFY_WINDOW_MS };
    failures.set(email, b);
  }
  return b;
}

export type VerifyResult = { ok: true; email: string } | { ok: false; locked: boolean; email: string | null };

/**
 * Checks a code. Same steps for listed and unlisted addresses. After
 * MAX_VERIFY_FAILURES wrong tries in 15 minutes the pending code is consumed
 * and further tries are refused until the window ends.
 */
export async function verifyTeamCode(rawEmail: unknown, rawCode: unknown): Promise<VerifyResult> {
  const email = normaliseEmail(rawEmail);
  if (!email) {
    console.warn('[admin] team code refused: (invalid email)');
    return { ok: false, locked: false, email: null };
  }
  const now = Date.now();
  const bucket = failureBucket(email, now);
  if (bucket.count >= MAX_VERIFY_FAILURES) {
    console.warn(`[admin] team code refused (locked): ${email}`);
    return { ok: false, locked: true, email };
  }
  // Count this try now, before the first await: Node runs this synchronously,
  // so guesses sent at the same moment can't all see the same count. A right
  // code clears the bucket below.
  const attempt = (bucket.count += 1);

  const code = typeof rawCode === 'string' ? rawCode.trim().slice(0, 32) : '';
  const candidate = codeHash(email, code);
  const pending = await db
    .select({ id: emailCodes.id, code: emailCodes.code })
    .from(emailCodes)
    .where(
      and(
        eq(emailCodes.email, rowEmail(email)),
        like(emailCodes.code, `${CODE_PREFIX}%`),
        isNull(emailCodes.consumedAt),
        gt(emailCodes.expiresAt, new Date(now)),
      ),
    );
  let match: string | null = null;
  for (const row of pending) if (safeEqual(row.code, candidate)) match = row.id;

  if (match && /^\d{6}$/.test(code) && isTeamEmail(email)) {
    // Single use: only the request that flips consumed_at wins.
    const [used] = await db
      .update(emailCodes)
      .set({ consumedAt: new Date() })
      .where(and(eq(emailCodes.id, match), isNull(emailCodes.consumedAt)))
      .returning({ id: emailCodes.id });
    if (used) {
      failures.delete(email);
      console.log(`[admin] team sign-in: ${email}`);
      return { ok: true, email };
    }
  }

  if (attempt >= MAX_VERIFY_FAILURES) {
    await db
      .update(emailCodes)
      .set({ consumedAt: new Date() })
      .where(and(eq(emailCodes.email, rowEmail(email)), like(emailCodes.code, `${CODE_PREFIX}%`), isNull(emailCodes.consumedAt)));
  }
  console.warn(`[admin] team code refused: ${email}`);
  return { ok: false, locked: attempt >= MAX_VERIFY_FAILURES, email };
}

/* ----------------------------------------------------------- cookie */

function cookieSig(payload: string): string {
  return createHmac('sha256', teamKey('dibbs-team-session-key-v1'))
    .update(`dibbs-team-session.${payload}`)
    .digest('base64url');
}

export function teamCookieValue(email: string, expiresAt = Date.now() + TEAM_SESSION_TTL_MS): string {
  const payload = Buffer.from(JSON.stringify({ v: 1, e: email, x: expiresAt })).toString('base64url');
  return `${payload}.${cookieSig(payload)}`;
}

/** The signed-in team email, or null. Checks signature, expiry and the current list. */
export function readTeamCookie(value: string | undefined): string | null {
  if (!value || value.length > 1024) return null;
  const parts = value.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts as [string, string];
  if (!safeEqual(sig, cookieSig(payload))) return null;
  let data: unknown;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const { v, e, x } = (data ?? {}) as { v?: unknown; e?: unknown; x?: unknown };
  if (v !== 1 || typeof x !== 'number' || !Number.isFinite(x)) return null;
  const now = Date.now();
  if (x <= now || x > now + TEAM_SESSION_TTL_MS + 60_000) return null;
  const email = normaliseEmail(e);
  return email && isTeamEmail(email) ? email : null;
}

/* ------------------------------------------------------------ stats */

/**
 * What the team may see. An explicit allowlist, field by field: never spread
 * getAdminStats(). No emails, names, recent accounts, storage or database
 * hosts, posting access or Dibbs-offer details.
 */
export function teamStatsFrom(s: AdminStats) {
  const series = (d: { day: string; count: number }[]) => d.map((p) => ({ day: String(p.day), count: Number(p.count) }));
  return {
    generatedAt: s.generatedAt,
    environment: s.environment,
    visits: {
      total: Number(s.visits.total),
      today: Number(s.visits.today),
      last7Days: Number(s.visits.last7Days),
      last30Days: Number(s.visits.last30Days),
      last30ByPlatform: {
        web: Number(s.visits.last30ByPlatform.web),
        ios: Number(s.visits.last30ByPlatform.ios),
        android: Number(s.visits.last30ByPlatform.android),
      },
      daily: series(s.visits.daily),
    },
    // Where visits and new accounts came from, last 30 days. Counts per fixed
    // source label only (backend/admin/visits.ts VISIT_SOURCES).
    sources: VISIT_SOURCES.map((name) => ({
      name,
      visits: Number(s.visits.last30BySource[name] ?? 0),
      signups: Number(s.signupSources[name] ?? 0),
    })),
    accounts: {
      total: Number(s.accounts.total),
      today: Number(s.accounts.today),
      last7Days: Number(s.accounts.last7Days),
      last30Days: Number(s.accounts.last30Days),
      daily: series(s.daily),
    },
    activity: {
      listings: Number(s.activity.listings),
      communityPosts: Number(s.activity.communityPosts),
      messages: Number(s.activity.messages),
    },
  };
}

/* ------------------------------------------------------------ tests */

export async function __teamMailSettledForTests(): Promise<void> {
  await Promise.all([...inflight]);
}

export function __resetTeamAuthForTests(): void {
  failures.clear();
}
