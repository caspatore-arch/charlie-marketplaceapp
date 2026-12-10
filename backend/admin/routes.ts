/**
 * Founder dashboard at /admin, separate from the app and its accounts.
 *
 * One password, ADMIN_PASSWORD, set only on the server host. Unset (or
 * shorter than 16 characters) means the whole /admin area answers 404.
 *
 * Signing in sets a cookie that keeps you signed in indefinitely: it is
 * re-issued on every visit, so it never runs out while you keep using it
 * (browsers cap a single cookie at about 400 days). The cookie value is an
 * HMAC of the password, so CHANGING ADMIN_PASSWORD SIGNS OUT EVERY OWNER
 * BROWSER — that is the way to revoke access if a device is lost.
 *
 * Two roles (see roleOf): 'owner' (the password; everything here) and 'team'
 * (people in DIBBS_TEAM_EMAILS who signed in with an emailed code; only the
 * team page and /admin/team/stats.json). Team sign-in lives in ./team.ts.
 * Team keys come from ADMIN_TEAM_SECRET, never from ADMIN_PASSWORD, so
 * changing the password doesn't sign out the team; rotating that secret (or
 * a restart while it is unset) does. Remove one person by deleting their
 * email from DIBBS_TEAM_EMAILS.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { desc } from 'drizzle-orm';

import { db } from '../db/client';
import { waitlistSignups } from '../db/schema';

import { rateLimit } from '../ratelimit';
import { searchAccessUsers, searchQuery, setAccessInput, setPostingAccess } from './access';
import { getAdminStats } from './stats';
import { dashboardPage, loginPage, teamCodePage, teamPage } from './page';
import {
  normaliseEmail,
  readTeamCookie,
  requestTeamCode,
  TEAM_COOKIE,
  TEAM_SESSION_TTL_MS,
  teamCookieValue,
  teamEnabled,
  teamStatsFrom,
  verifyTeamCode,
} from './team';

const COOKIE = 'dibbs_admin';
const MIN_PASSWORD_LENGTH = 16;
/** Browsers clamp Max-Age to ~400 days; refreshed on every visit. */
const COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

function adminPassword(): string | null {
  const v = process.env.ADMIN_PASSWORD?.trim();
  return v && v.length >= MIN_PASSWORD_LENGTH ? v : null;
}

function sessionValue(password: string): string {
  return createHmac('sha256', password).update('dibbs-admin-session-v1').digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function isHttps(c: Context): boolean {
  return c.req.header('x-forwarded-proto') === 'https' || new URL(c.req.url).protocol === 'https:';
}

function signedIn(c: Context, password: string): boolean {
  const cookie = getCookie(c, COOKIE);
  return !!cookie && safeEqual(cookie, sessionValue(password));
}

type Session = { role: 'owner' } | { role: 'team'; email: string } | null;

/** Who is asking. The owner cookie wins; a team cookie is re-checked in full every time. */
function sessionOf(c: Context): Session {
  const password = adminPassword();
  if (!password) return null;
  if (signedIn(c, password)) return { role: 'owner' };
  if (!teamEnabled()) return null;
  const email = readTeamCookie(getCookie(c, TEAM_COOKIE));
  return email ? { role: 'team', email } : null;
}

export function roleOf(c: Context): 'owner' | 'team' | null {
  return sessionOf(c)?.role ?? null;
}

/** Owner-only routes: null when allowed, else 401 (signed out) or 403 (team). */
function ownerOnly(c: Context): Response | null {
  const role = roleOf(c);
  if (role === 'owner') return null;
  return role === 'team' ? c.json({ error: 'Owner only.' }, 403) : c.json({ error: 'Signed out' }, 401);
}

/**
 * Cross-site request check for state-changing calls. The cookie is already
 * SameSite=Strict; on top of that a POST must carry an Origin (or, failing
 * that, a Referer) whose host is this server's host. Missing both = refused.
 */
function sameOrigin(c: Context): boolean {
  // Browsers send Sec-Fetch-Site and page script can't change it. Our pages
  // send Referrer-Policy: no-referrer, which can make Origin "null" on
  // same-origin POSTs, so this header is checked first when present.
  const site = c.req.header('sec-fetch-site');
  if (site) return site === 'same-origin';
  const source = c.req.header('origin') || c.req.header('referer');
  if (!source) return false;
  let host: string;
  try {
    host = new URL(source).host;
  } catch {
    return false;
  }
  const own = [c.req.header('x-forwarded-host'), c.req.header('host'), new URL(c.req.url).host];
  return own.some((h) => !!h && h.split(',')[0]!.trim() === host);
}

function setSession(c: Context, password: string) {
  setCookie(c, COOKIE, sessionValue(password), {
    path: '/admin',
    httpOnly: true,
    secure: isHttps(c),
    sameSite: 'Strict',
    maxAge: COOKIE_MAX_AGE,
  });
}

export const adminApp = new Hono();

// Never cache, never index, never frame.
adminApp.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'no-referrer');
});

// Disabled entirely until a strong password is configured.
adminApp.use('*', async (c, next) => {
  if (!adminPassword()) return c.notFound();
  return next();
});

// Guessing limits: 5 tries per 15 min per address, and 20 per 15 min in total
// (the per-address one can be dodged by faking proxy headers; the total can't).
adminApp.post('/login', rateLimit('admin.login.ip', 5, 15 * 60_000));
adminApp.post('/login', rateLimit('admin.login.all', 20, 15 * 60_000, () => 'all'));

adminApp.get('/', (c) => {
  const password = adminPassword()!;
  const session = sessionOf(c);
  if (session?.role === 'team') return c.html(teamPage(session.email));
  if (session?.role !== 'owner') return c.html(loginPage(undefined, teamEnabled()));
  setSession(c, password); // slide the expiry forward on every visit
  return c.html(dashboardPage());
});

adminApp.post('/login', async (c) => {
  const password = adminPassword()!;
  const body = await c.req.parseBody();
  const attempt = typeof body.password === 'string' ? body.password : '';
  if (!safeEqual(sessionValue(attempt), sessionValue(password))) {
    return c.html(loginPage('That password is not right.', teamEnabled()), 401);
  }
  setSession(c, password);
  return c.redirect('/admin', 303);
});

adminApp.post('/logout', (c) => {
  deleteCookie(c, COOKIE, { path: '/admin' });
  deleteCookie(c, TEAM_COOKIE, { path: '/admin' });
  return c.redirect('/admin', 303);
});

adminApp.get('/stats.json', async (c) => {
  const denied = ownerOnly(c);
  if (denied) return denied;
  return c.json(await getAdminStats());
});

// Waitlist emails as a CSV download. Same sign-in check as stats, and limited
// like the account search.
adminApp.get('/waitlist.csv', rateLimit('admin.waitlist.ip', 30, 60_000));
adminApp.get('/waitlist.csv', async (c) => {
  const password = adminPassword()!;
  if (!signedIn(c, password)) return c.redirect('/admin', 303);
  const rows = await db
    .select({ email: waitlistSignups.email, createdAt: waitlistSignups.createdAt })
    .from(waitlistSignups)
    .orderBy(desc(waitlistSignups.createdAt));
  // Quote every cell, and defuse a leading = + - @ so a spreadsheet won't run it.
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const csv = ['email,joined', ...rows.map((r) => `${cell(r.email)},${cell(r.createdAt.toISOString())}`)].join('\r\n');
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header('Content-Disposition', 'attachment; filename="dibbs-waitlist.csv"');
  return c.body(csv);
});

// ---- Team sign-in (emailed code) and the team's read-only numbers ----
// Off (404) unless DIBBS_TEAM_EMAILS lists someone. Limited per address and
// in total like /login; the per-email limits live in ./team.ts.
adminApp.use('/team/code', async (c, next) => (teamEnabled() ? next() : c.notFound()));
adminApp.use('/team/verify', async (c, next) => (teamEnabled() ? next() : c.notFound()));
adminApp.post('/team/code', rateLimit('admin.team.code.ip', 10, 15 * 60_000));
adminApp.post('/team/code', rateLimit('admin.team.code.all', 60, 15 * 60_000, () => 'all'));
adminApp.post('/team/verify', rateLimit('admin.team.verify.ip', 10, 15 * 60_000));
adminApp.post('/team/verify', rateLimit('admin.team.verify.all', 50, 15 * 60_000, () => 'all'));
adminApp.get('/team/stats.json', rateLimit('admin.team.stats.ip', 60, 60_000));

adminApp.post('/team/code', async (c) => {
  if (!sameOrigin(c)) return c.html(loginPage('Cross-site request refused.', true), 403);
  const body = await c.req.parseBody();
  await requestTeamCode(body.email);
  // Same page and status whether or not the address is listed.
  return c.html(teamCodePage(normaliseEmail(body.email) ?? ''));
});

adminApp.post('/team/verify', async (c) => {
  if (!sameOrigin(c)) return c.html(loginPage('Cross-site request refused.', true), 403);
  const body = await c.req.parseBody();
  const result = await verifyTeamCode(body.email, body.code);
  if (!result.ok) {
    return result.locked
      ? c.html(teamCodePage(result.email ?? '', 'Too many wrong codes. Wait 15 minutes, then request a new code.'), 429)
      : c.html(teamCodePage(result.email ?? '', 'That code is wrong or has expired.'), 401);
  }
  setCookie(c, TEAM_COOKIE, teamCookieValue(result.email), {
    path: '/admin',
    httpOnly: true,
    secure: isHttps(c),
    sameSite: 'Strict',
    maxAge: Math.floor(TEAM_SESSION_TTL_MS / 1000),
  });
  return c.redirect('/admin', 303);
});

adminApp.get('/team/stats.json', async (c) => {
  if (!roleOf(c)) return c.json({ error: 'Signed out' }, 401);
  return c.json(teamStatsFrom(await getAdminStats()));
});

// Posting access (who may buy, sell, offer, book and post). Same sign-in
// check as stats, limited like login (per address and in total), and the
// POST also has to pass the same-origin check.
adminApp.get('/users.json', rateLimit('admin.users.ip', 60, 60_000));
adminApp.get('/users.json', rateLimit('admin.users.all', 240, 60_000, () => 'all'));
adminApp.post('/users/access', rateLimit('admin.access.ip', 30, 60_000));
adminApp.post('/users/access', rateLimit('admin.access.all', 120, 60_000, () => 'all'));

adminApp.get('/users.json', async (c) => {
  const denied = ownerOnly(c);
  if (denied) return denied;
  const parsed = searchQuery.safeParse({ q: c.req.query('q') ?? '' });
  if (!parsed.success) return c.json({ error: 'Search is too long.' }, 400);
  return c.json({ users: await searchAccessUsers(parsed.data.q) });
});

adminApp.post('/users/access', async (c) => {
  const denied = ownerOnly(c);
  if (denied) return denied;
  if (!sameOrigin(c)) return c.json({ error: 'Cross-site request refused.' }, 403);
  // JSON only: a plain cross-site form can't send this content type.
  if (!c.req.header('content-type')?.startsWith('application/json')) return c.json({ error: 'Send JSON.' }, 415);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Send JSON.' }, 400);
  }
  const parsed = setAccessInput.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Pick an account and Default, Approved or Blocked.' }, 400);
  const user = await setPostingAccess(parsed.data);
  if (!user) return c.json({ error: 'No open account with that id.' }, 404);
  return c.json({ user });
});
